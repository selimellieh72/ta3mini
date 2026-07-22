import { z } from 'zod';

// The daily suggestion card is the model's output — untrusted input (rules/30).
// It must parse to exactly { text, meal? }; meal (when present) names a specific
// dish with a sane kcal (1..5000). Model output is never persisted unvalidated.
const suggestionMealSchema = z.object({
  name: z.string().min(1),
  kcal: z.number().int().min(1).max(5000),
});

export const suggestionCardSchema = z.object({
  text: z.string().min(1),
  meal: suggestionMealSchema.optional(),
});

export type SuggestionMeal = z.infer<typeof suggestionMealSchema>;
export type SuggestionCard = z.infer<typeof suggestionCardSchema>;

// The JSON.parse boundary, typed entirely through zod (mirrors chat's
// action-protocol.ts): the raw completion is parsed inside a zod transform whose
// output feeds the schema via .pipe, so no `any`/`unknown` annotation ever
// touches the untrusted value (rules/40).
const suggestionCardFromJson = z
  .string()
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw);
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'not valid JSON' });
      return z.NEVER;
    }
  })
  .pipe(suggestionCardSchema);

export type ParseSuggestionResult = { ok: true; card: SuggestionCard } | { ok: false };

// Parse a raw completion into a typed card, or a failure marker. Never throws:
// the caller owns the repair-retry / 503 decision (rules/30, D14).
export function parseSuggestionCard(raw: string): ParseSuggestionResult {
  const result = suggestionCardFromJson.safeParse(raw);
  return result.success ? { ok: true, card: result.data } : { ok: false };
}
