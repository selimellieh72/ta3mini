import { z } from 'zod';

// The optional specific dish inside the daily card (name + kcal only).
export const SuggestionMealSchema = z.object({
  name: z.string(),
  kcal: z.number(),
});
export type SuggestionMeal = z.infer<typeof SuggestionMealSchema>;

// GET /suggestions/daily payload (US-08): a friendly card + an optional dish.
// The same shape is reused for the `dailySuggestion` field of GET /home.
export const DailySuggestionSchema = z.object({
  text: z.string(),
  meal: SuggestionMealSchema.optional(),
});
export type DailySuggestion = z.infer<typeof DailySuggestionSchema>;
