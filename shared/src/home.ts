import { z } from 'zod';
import { MealSourceSchema, RingStatusSchema } from './meals';
import { DailySuggestionSchema } from './suggestions';

// The GET /home composite payload (mirrors src/home/dto/home-response.dto.ts).
// DB-only, zero LLM. Field names are the SPA contract (US-16) — kept EXACT.

export const HomeUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  timezone: z.string(),
  xpTotal: z.number(),
});
export type HomeUser = z.infer<typeof HomeUserSchema>;

export const HomeTodaySchema = z.object({
  localDate: z.string(),
  budgetKcal: z.number(),
  consumedKcal: z.number(),
  remainingKcal: z.number(),
  status: RingStatusSchema,
  overBy: z.number(),
});
export type HomeToday = z.infer<typeof HomeTodaySchema>;

export const MacroSchema = z.object({
  consumed: z.number(),
  target: z.number(),
});
export type Macro = z.infer<typeof MacroSchema>;

export const HomeMacrosSchema = z.object({
  protein: MacroSchema,
  carb: MacroSchema,
  fat: MacroSchema,
});
export type HomeMacros = z.infer<typeof HomeMacrosSchema>;

export const HomeMealSchema = z.object({
  id: z.string(),
  name: z.string(),
  kcal: z.number(),
  proteinG: z.number(),
  carbG: z.number(),
  fatG: z.number(),
  source: MealSourceSchema,
  loggedAt: z.string(),
});
export type HomeMeal = z.infer<typeof HomeMealSchema>;

export const HomeQuestSchema = z.object({
  code: z.string(),
  title: z.string(),
  progress: z.number(),
  targetCount: z.number(),
  completed: z.boolean(),
  xpReward: z.number(),
});
export type HomeQuest = z.infer<typeof HomeQuestSchema>;

// The lighter thread shape home exposes (role/content/createdAt only). The DTO
// types `role` as a plain string, so the contract keeps it a string here.
export const HomeThreadMessageSchema = z.object({
  role: z.string(),
  content: z.string(),
  createdAt: z.string(),
});
export type HomeThreadMessage = z.infer<typeof HomeThreadMessageSchema>;

export const HomeResponseSchema = z.object({
  user: HomeUserSchema,
  today: HomeTodaySchema,
  macros: HomeMacrosSchema,
  meals: z.array(HomeMealSchema),
  quests: z.array(HomeQuestSchema),
  dailySuggestion: DailySuggestionSchema.nullable(),
  thread: z.array(HomeThreadMessageSchema),
});
export type HomeResponse = z.infer<typeof HomeResponseSchema>;
