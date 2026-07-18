// The daily-ring math, in one place (rules/00 — DRY applies to decisions). Both
// the meal-write response and GET /home derive today's ring from these pure
// functions, so the green/yellow/over thresholds never drift between the two.
// Pure: no I/O, no Prisma — a util like mifflin/local-day (rules/00).

export type RingStatus = 'green' | 'yellow' | 'over';

// consumed <= 85% of budget → green; >85% and <=100% → yellow; >100% → over.
const YELLOW_FROM_RATIO = 0.85;

export interface Ring {
  budgetKcal: number;
  consumedKcal: number;
  remainingKcal: number;
  status: RingStatus;
  overBy: number;
}

export interface ConsumedTotals {
  kcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
}

// What sumConsumed reads off each meal (Prisma's Meal satisfies this).
interface MacroCarrier {
  kcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
}

/**
 * Today's ring from the frozen budget + kcal consumed (US-09). Never an error
 * state and never blocks logging — `over` is a status, not a failure (rules/20).
 */
export function computeRing(budgetKcal: number, consumedKcal: number): Ring {
  const remainingKcal = budgetKcal - consumedKcal;
  const overBy = consumedKcal > budgetKcal ? consumedKcal - budgetKcal : 0;
  let status: RingStatus;
  if (consumedKcal > budgetKcal) {
    status = 'over';
  } else if (consumedKcal > budgetKcal * YELLOW_FROM_RATIO) {
    status = 'yellow';
  } else {
    status = 'green';
  }
  return { budgetKcal, consumedKcal, remainingKcal, status, overBy };
}

/** Sum kcal + macros across a day's (already deletedAt-filtered) meals. */
export function sumConsumed(meals: MacroCarrier[]): ConsumedTotals {
  return meals.reduce<ConsumedTotals>(
    (acc, meal) => ({
      kcal: acc.kcal + meal.kcal,
      proteinG: acc.proteinG + meal.proteinG,
      carbG: acc.carbG + meal.carbG,
      fatG: acc.fatG + meal.fatG,
    }),
    { kcal: 0, proteinG: 0, carbG: 0, fatG: 0 },
  );
}
