// Pure daily-budget math (Mifflin-St Jeor). No I/O, no Prisma — this is the
// single home of the budget formula (DRY on decisions, rules/00 lesson from C).

export type Sex = 'MALE' | 'FEMALE';
export type ActivityLevel = 'SEDENTARY' | 'LIGHT' | 'MODERATE' | 'ACTIVE' | 'VERY_ACTIVE';
export type GoalPace = 'MAINTAIN' | 'MILD' | 'MODERATE' | 'AGGRESSIVE';

export interface BudgetInput {
  age: number;
  sex: Sex;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goalPace: GoalPace;
}

export interface Budget {
  budgetKcal: number;
  proteinTargetG: number;
  carbTargetG: number;
  fatTargetG: number;
}

const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  ACTIVE: 1.725,
  VERY_ACTIVE: 1.9,
};

const GOAL_DEFICITS_KCAL: Record<GoalPace, number> = {
  MAINTAIN: 0,
  MILD: 250,
  MODERATE: 500,
  AGGRESSIVE: 750,
};

const MIN_KCAL = 1200;
const PROTEIN_G_PER_KG = 1.6;
const FAT_KCAL_FRACTION = 0.25;
const KCAL_PER_G_PROTEIN = 4;
const KCAL_PER_G_CARB = 4;
const KCAL_PER_G_FAT = 9;

/** Mifflin-St Jeor basal metabolic rate (kcal/day). */
function basalMetabolicRate(input: BudgetInput): number {
  const base = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age;
  return input.sex === 'MALE' ? base + 5 : base - 161;
}

/**
 * Daily calorie budget + macro targets. BMR × activity factor − goal deficit,
 * floored at MIN_KCAL. Protein 1.6 g/kg, fat 25% of kcal, carbs the remainder.
 */
export function computeBudget(input: BudgetInput): Budget {
  const tdee = basalMetabolicRate(input) * ACTIVITY_FACTORS[input.activity];
  const deficit = GOAL_DEFICITS_KCAL[input.goalPace];
  const budgetKcal = Math.max(MIN_KCAL, Math.round(tdee - deficit));

  const proteinTargetG = Math.round(PROTEIN_G_PER_KG * input.weightKg);
  const fatTargetG = Math.round((FAT_KCAL_FRACTION * budgetKcal) / KCAL_PER_G_FAT);

  const remainingKcal =
    budgetKcal - proteinTargetG * KCAL_PER_G_PROTEIN - fatTargetG * KCAL_PER_G_FAT;
  const carbTargetG = Math.max(0, Math.round(remainingKcal / KCAL_PER_G_CARB));

  return { budgetKcal, proteinTargetG, carbTargetG, fatTargetG };
}
