import { z } from 'zod';

// Profile / onboarding wire contracts (mirror src/profile/dto/onboarding.dto.ts
// and the Prisma enums). Ranges match the server ValidationPipe so a malformed
// payload is caught client-side the same way the server would reject it.

export const SexSchema = z.enum(['MALE', 'FEMALE']);
export type Sex = z.infer<typeof SexSchema>;

export const ActivityLevelSchema = z.enum([
  'SEDENTARY',
  'LIGHT',
  'MODERATE',
  'ACTIVE',
  'VERY_ACTIVE',
]);
export type ActivityLevel = z.infer<typeof ActivityLevelSchema>;

export const GoalPaceSchema = z.enum(['MAINTAIN', 'MILD', 'MODERATE', 'AGGRESSIVE']);
export type GoalPace = z.infer<typeof GoalPaceSchema>;

// POST /onboarding body: the quiz answers that feed the Mifflin-St Jeor budget
// (US-03). Ranges validated server-side by the global ValidationPipe.
export const OnboardingRequestSchema = z.object({
  age: z.number().int().min(13).max(100),
  sex: SexSchema,
  heightCm: z.number().min(100).max(250),
  weightKg: z.number().min(30).max(300),
  activity: ActivityLevelSchema,
  goalPace: GoalPaceSchema,
});
export type OnboardingRequest = z.infer<typeof OnboardingRequestSchema>;

// PATCH /profile body: every field optional (PartialType on the server, US-04).
export const UpdateProfileRequestSchema = OnboardingRequestSchema.partial();
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

// POST /onboarding + PATCH /profile response: today's frozen budget snapshot.
export const BudgetResponseSchema = z.object({
  budgetKcal: z.number(),
  proteinTargetG: z.number(),
  carbTargetG: z.number(),
  fatTargetG: z.number(),
  localDate: z.string(),
});
export type BudgetResponse = z.infer<typeof BudgetResponseSchema>;

// GET /profile response: the user's current onboarding answers (US-04).
export const ProfileResponseSchema = z.object({
  age: z.number(),
  sex: SexSchema,
  heightCm: z.number(),
  weightKg: z.number(),
  activity: ActivityLevelSchema,
  goalPace: GoalPaceSchema,
});
export type ProfileResponse = z.infer<typeof ProfileResponseSchema>;
