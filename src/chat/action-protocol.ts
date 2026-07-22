import { z } from 'zod';

// The LLM's output is untrusted input (rules/30) — it must parse to exactly one
// of these four actions, discriminated on "action". kcal is an integer 1..5000;
// macros are non-negative (rules/30 table, §6). Model output is never persisted
// unvalidated.

const mealSchema = z.object({
  name: z.string().min(1),
  kcal: z.number().int().min(1).max(5000),
  protein_g: z.number().min(0),
  carb_g: z.number().min(0),
  fat_g: z.number().min(0),
});

const logMealSchema = z.object({
  action: z.literal('log_meal'),
  assistant_text: z.string(),
  meal: mealSchema,
});

const clarifySchema = z.object({
  action: z.literal('clarify'),
  assistant_text: z.string(),
  question: z.string(),
  // Required best-guess meal — what makes clarify-once mechanically satisfiable
  // (D15): the second clarify is converted into a log_meal from this payload.
  fallback_meal: mealSchema,
});

const suggestOptionsSchema = z.object({
  action: z.literal('suggest_options'),
  assistant_text: z.string(),
  options: z.array(mealSchema).min(1).max(3), // ≤3 options (US-07)
});

const offTopicSchema = z.object({
  action: z.literal('off_topic'),
  assistant_text: z.string(),
});

export const chatActionSchema = z.discriminatedUnion('action', [
  logMealSchema,
  clarifySchema,
  suggestOptionsSchema,
  offTopicSchema,
]);

export type ChatMeal = z.infer<typeof mealSchema>;
export type ChatAction = z.infer<typeof chatActionSchema>;
export type LogMealAction = z.infer<typeof logMealSchema>;
export type ClarifyAction = z.infer<typeof clarifySchema>;

// The JSON.parse boundary, typed entirely through zod: the raw completion string
// is parsed inside a zod transform (whose output feeds the discriminated union
// via .pipe), so no `any`/`unknown` annotation ever touches the untrusted value
// (rules/40). JSON.parse's `any` result flows straight into schema validation.
const chatActionFromJson = z
  .string()
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw);
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'not valid JSON' });
      return z.NEVER;
    }
  })
  .pipe(chatActionSchema);

export type ParseChatActionResult = { ok: true; action: ChatAction } | { ok: false };

// Parse a raw completion into a typed action, or a failure marker. Never throws:
// the caller owns the repair-retry / 503 decision (rules/30, D14).
export function parseChatAction(raw: string): ParseChatActionResult {
  const result = chatActionFromJson.safeParse(raw);
  return result.success ? { ok: true, action: result.data } : { ok: false };
}
