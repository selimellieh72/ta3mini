import { z } from 'zod';

// Ring + meal enums live here (the meal domain owns them); home re-uses them.
export const RingStatusSchema = z.enum(['green', 'yellow', 'over']);
export type RingStatus = z.infer<typeof RingStatusSchema>;

export const MealSourceSchema = z.enum(['LLM', 'SEED', 'RELOG', 'MANUAL']);
export type MealSource = z.infer<typeof MealSourceSchema>;

// The client may declare a meal as an LLM proposal or typed by hand; SEED/RELOG
// are assigned server-side and never accepted from the client.
export const ClientMealSourceSchema = z.enum(['LLM', 'MANUAL']);
export type ClientMealSource = z.infer<typeof ClientMealSourceSchema>;

// POST /meals request: confirm & persist a proposed/manual meal, idempotent per
// clientRequestId (D9).
export const CreateMealRequestSchema = z.object({
  clientRequestId: z.string().uuid(),
  name: z.string(),
  kcal: z.number().int().min(0),
  proteinG: z.number().min(0),
  carbG: z.number().min(0),
  fatG: z.number().min(0),
  source: ClientMealSourceSchema.optional(),
});
export type CreateMealRequest = z.infer<typeof CreateMealRequestSchema>;

// POST /meals/:id/relog request: copy a past meal to today (D18).
export const RelogMealRequestSchema = z.object({
  clientRequestId: z.string().uuid(),
});
export type RelogMealRequest = z.infer<typeof RelogMealRequestSchema>;

// Today's ring as returned after a meal write (fresh numbers, US-09).
export const RingSchema = z.object({
  budgetKcal: z.number(),
  consumedKcal: z.number(),
  remainingKcal: z.number(),
  status: RingStatusSchema,
  overBy: z.number(),
});
export type Ring = z.infer<typeof RingSchema>;

// The persisted meal echoed back to the client (loggedAt is an ISO string).
export const MealSchema = z.object({
  id: z.string(),
  name: z.string(),
  kcal: z.number(),
  proteinG: z.number(),
  carbG: z.number(),
  fatG: z.number(),
  source: MealSourceSchema,
  seedFoodId: z.string().nullable(),
  loggedAt: z.string(),
});
export type Meal = z.infer<typeof MealSchema>;

// POST /meals and POST /meals/:id/relog response.
export const MealResponseSchema = z.object({
  meal: MealSchema,
  xpGranted: z.number(),
  today: RingSchema,
});
export type MealResponse = z.infer<typeof MealResponseSchema>;

// DELETE /meals/:id response (soft delete; XP stays, D17).
export const DeleteMealResponseSchema = z.object({
  deleted: z.literal(true),
});
export type DeleteMealResponse = z.infer<typeof DeleteMealResponseSchema>;
