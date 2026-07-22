import { z } from 'zod';
import { MealSourceSchema } from './meals';

// GET /days query (US-12): cursor-paginate history newest-first. `before` is an
// exclusive 'YYYY-MM-DD' cursor; `limit` is capped at 30 and defaults to 30
// server-side, so a client may omit it (that is the schema INPUT type).
export const DaysQuerySchema = z.object({
  before: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  limit: z.number().int().min(1).max(30).default(30),
});
export type DaysQuery = z.infer<typeof DaysQuerySchema>;

// A single meal within a past day (US-11): the identity + macros the SPA needs to
// render it and offer "log again". Non-deleted meals only; loggedAt is an ISO
// string. Shape matches the meal fields the days DTO echoes (no seedFoodId).
export const DayMealSchema = z.object({
  id: z.string(),
  name: z.string(),
  kcal: z.number(),
  proteinG: z.number(),
  carbG: z.number(),
  fatG: z.number(),
  source: MealSourceSchema,
  loggedAt: z.string(),
});
export type DayMeal = z.infer<typeof DayMealSchema>;

// One past day: its frozen budget snapshot, what was actually consumed, and its
// live meals (so the history can relog any of them, US-11).
export const DayHistoryItemSchema = z.object({
  localDate: z.string(),
  budgetKcal: z.number(),
  proteinTargetG: z.number(),
  carbTargetG: z.number(),
  fatTargetG: z.number(),
  consumedKcal: z.number(),
  consumedProteinG: z.number(),
  consumedCarbG: z.number(),
  consumedFatG: z.number(),
  mealCount: z.number(),
  meals: z.array(DayMealSchema),
});
export type DayHistoryItem = z.infer<typeof DayHistoryItemSchema>;

// GET /days response: a newest-first page plus the cursor for the next page.
export const DaysHistoryResponseSchema = z.object({
  days: z.array(DayHistoryItemSchema),
  nextBefore: z.string().nullable(),
});
export type DaysHistoryResponse = z.infer<typeof DaysHistoryResponseSchema>;
