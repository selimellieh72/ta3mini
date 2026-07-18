import { BudgetInput, computeBudget } from './mifflin';

describe('computeBudget', () => {
  it('computes a male budget (Mifflin + activity − deficit, macros split)', () => {
    const input: BudgetInput = {
      age: 30,
      sex: 'MALE',
      heightCm: 180,
      weightKg: 80,
      activity: 'MODERATE',
      goalPace: 'MILD',
    };
    // BMR 1780 × 1.55 = 2759 − 250 = 2509.
    expect(computeBudget(input)).toEqual({
      budgetKcal: 2509,
      proteinTargetG: 128, // 1.6 × 80
      fatTargetG: 70, // 25% of 2509 / 9
      carbTargetG: 342, // remainder / 4
    });
  });

  it('computes a female budget (−161 constant, sedentary, maintain)', () => {
    const input: BudgetInput = {
      age: 25,
      sex: 'FEMALE',
      heightCm: 165,
      weightKg: 60,
      activity: 'SEDENTARY',
      goalPace: 'MAINTAIN',
    };
    // BMR 1345.25 × 1.2 = 1614.3 → 1614, no deficit.
    expect(computeBudget(input)).toEqual({
      budgetKcal: 1614,
      proteinTargetG: 96,
      fatTargetG: 45,
      carbTargetG: 206,
    });
  });

  it('floors the budget at 1200 kcal for an aggressive deficit', () => {
    const input: BudgetInput = {
      age: 25,
      sex: 'FEMALE',
      heightCm: 150,
      weightKg: 45,
      activity: 'SEDENTARY',
      goalPace: 'AGGRESSIVE',
    };
    // TDEE 1321.8 − 750 = 571.8, floored to 1200.
    const budget = computeBudget(input);
    expect(budget.budgetKcal).toBe(1200);
    expect(budget.proteinTargetG).toBe(72);
  });

  it('increases the budget monotonically with activity level', () => {
    const base: BudgetInput = {
      age: 30,
      sex: 'MALE',
      heightCm: 180,
      weightKg: 80,
      activity: 'SEDENTARY',
      goalPace: 'MAINTAIN',
    };
    const sedentary = computeBudget({ ...base, activity: 'SEDENTARY' }).budgetKcal;
    const light = computeBudget({ ...base, activity: 'LIGHT' }).budgetKcal;
    const active = computeBudget({ ...base, activity: 'ACTIVE' }).budgetKcal;
    const veryActive = computeBudget({ ...base, activity: 'VERY_ACTIVE' }).budgetKcal;
    expect(sedentary).toBeLessThan(light);
    expect(light).toBeLessThan(active);
    expect(active).toBeLessThan(veryActive);
  });

  it('gives a male a higher budget than a female with identical inputs', () => {
    const shared: Omit<BudgetInput, 'sex'> = {
      age: 30,
      heightCm: 175,
      weightKg: 70,
      activity: 'MODERATE',
      goalPace: 'MAINTAIN',
    };
    expect(computeBudget({ ...shared, sex: 'MALE' }).budgetKcal).toBeGreaterThan(
      computeBudget({ ...shared, sex: 'FEMALE' }).budgetKcal,
    );
  });
});
