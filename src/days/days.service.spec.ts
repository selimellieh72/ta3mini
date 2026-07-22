import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ActivityLevel, Day, GoalPace, Meal, MealSource, Profile, Sex } from '@prisma/client';
import { computeBudget } from '../common/utils/mifflin';
import { DaysRepository } from './days.repository';
import { DaysService } from './days.service';

// Service tier: faked repository (rules/40). Proves the lazy-snapshot branches,
// the not_onboarded gate, and that creation delegates to the conflict-safe repo
// insert (the concurrent-create race is now the repository's job, tested at the
// integration tier against real Postgres).
describe('DaysService', () => {
  let service: DaysService;
  let repo: {
    findDay: jest.Mock;
    createDayIfAbsent: jest.Mock;
    updateDayBudget: jest.Mock;
    findProfileForUser: jest.Mock;
    listHistory: jest.Mock;
    sumMealsByLocalDate: jest.Mock;
    listMealsByLocalDate: jest.Mock;
  };

  const profile: Profile = {
    userId: 'u1',
    age: 28,
    sex: Sex.MALE,
    heightCm: 175,
    weightKg: 72,
    activity: ActivityLevel.MODERATE,
    goalPace: GoalPace.MILD,
    updatedAt: new Date(),
  };

  const expectedBudget = computeBudget({
    age: 28,
    sex: Sex.MALE,
    heightCm: 175,
    weightKg: 72,
    activity: ActivityLevel.MODERATE,
    goalPace: GoalPace.MILD,
  });

  const existingDay: Day = {
    id: 'd1',
    userId: 'u1',
    localDate: '2026-07-19',
    budgetKcal: 999,
    proteinTargetG: 1,
    carbTargetG: 1,
    fatTargetG: 1,
    createdAt: new Date(),
  };

  beforeEach(async () => {
    repo = {
      findDay: jest.fn(),
      createDayIfAbsent: jest.fn(),
      updateDayBudget: jest.fn(),
      findProfileForUser: jest.fn(),
      listHistory: jest.fn(),
      sumMealsByLocalDate: jest.fn(),
      listMealsByLocalDate: jest.fn().mockResolvedValue([]),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [DaysService, { provide: DaysRepository, useValue: repo }],
    }).compile();

    service = moduleRef.get(DaysService);
  });

  describe('ensureDay', () => {
    it('returns the existing day without reading the profile or creating a row', async () => {
      repo.findDay.mockResolvedValue(existingDay);

      const result = await service.ensureDay('u1', 'Asia/Beirut');

      expect(result).toBe(existingDay);
      expect(repo.findProfileForUser).not.toHaveBeenCalled();
      expect(repo.createDayIfAbsent).not.toHaveBeenCalled();
    });

    it("creates today's snapshot from the profile budget via the conflict-safe insert when missing", async () => {
      repo.findDay.mockResolvedValue(null);
      repo.findProfileForUser.mockResolvedValue(profile);
      const created = { ...existingDay, ...expectedBudget };
      repo.createDayIfAbsent.mockResolvedValue(created);

      const result = await service.ensureDay('u1', 'Asia/Beirut');

      // Delegates to the conflict-safe insert (INSERT .. ON CONFLICT DO NOTHING);
      // a concurrent first-write no longer surfaces as a service-level P2002.
      expect(repo.createDayIfAbsent).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u1', ...expectedBudget }),
        undefined,
      );
      expect(result).toBe(created);
    });

    it('throws not_onboarded (409) when no profile exists', async () => {
      repo.findDay.mockResolvedValue(null);
      repo.findProfileForUser.mockResolvedValue(null);

      await expect(service.ensureDay('u1', 'Asia/Beirut')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('recomputeToday', () => {
    it("overwrites today's existing budget from the current profile", async () => {
      repo.findProfileForUser.mockResolvedValue(profile);
      repo.findDay.mockResolvedValue(existingDay);
      const updated = { ...existingDay, ...expectedBudget };
      repo.updateDayBudget.mockResolvedValue(updated);

      const result = await service.recomputeToday('u1', 'Asia/Beirut');

      expect(repo.updateDayBudget).toHaveBeenCalledWith('d1', expectedBudget, undefined);
      expect(repo.createDayIfAbsent).not.toHaveBeenCalled();
      expect(result).toBe(updated);
    });
  });

  describe('getHistory', () => {
    const historyDay = (localDate: string): Day => ({
      id: `d-${localDate}`,
      userId: 'u1',
      localDate,
      budgetKcal: 2100,
      proteinTargetG: 150,
      carbTargetG: 210,
      fatTargetG: 70,
      createdAt: new Date(),
    });

    const mealRow = (localDate: string, name: string, loggedAt: Date): Meal => ({
      id: `m-${name}`,
      userId: 'u1',
      dayId: `d-${localDate}`,
      localDate,
      clientRequestId: `crid-${name}`,
      name,
      kcal: 300,
      proteinG: 15,
      carbG: 20,
      fatG: 12,
      source: MealSource.SEED,
      seedFoodId: null,
      loggedAt,
      deletedAt: null,
    });

    it('joins each day to its consumed totals and meals, paging with nextBefore when the page is full', async () => {
      const days = [historyDay('2026-07-18'), historyDay('2026-07-17')];
      repo.listHistory.mockResolvedValue(days);
      repo.sumMealsByLocalDate.mockResolvedValue([
        {
          localDate: '2026-07-18',
          kcal: 1450,
          proteinG: 88.4,
          carbG: 160.2,
          fatG: 45.5,
          mealCount: 2,
        },
      ]);
      repo.listMealsByLocalDate.mockResolvedValue([
        mealRow('2026-07-18', 'Kibbeh', new Date('2026-07-18T09:00:00.000Z')),
        mealRow('2026-07-18', 'Manakish', new Date('2026-07-18T12:00:00.000Z')),
      ]);

      const result = await service.getHistory('u1', { before: undefined, limit: 2 });

      expect(repo.listHistory).toHaveBeenCalledWith('u1', undefined, 2);
      expect(repo.sumMealsByLocalDate).toHaveBeenCalledWith('u1', ['2026-07-18', '2026-07-17']);
      expect(repo.listMealsByLocalDate).toHaveBeenCalledWith('u1', ['2026-07-18', '2026-07-17']);
      // full page (length === limit) → cursor is the last item's localDate
      expect(result.nextBefore).toBe('2026-07-17');
      expect(result.days[0]).toEqual({
        localDate: '2026-07-18',
        budgetKcal: 2100,
        proteinTargetG: 150,
        carbTargetG: 210,
        fatTargetG: 70,
        consumedKcal: 1450,
        consumedProteinG: 88, // macros rounded like GET /home
        consumedCarbG: 160,
        consumedFatG: 46,
        mealCount: 2,
        // that day's live meals, oldest-first, mapped to the wire shape (US-11)
        meals: [
          {
            id: 'm-Kibbeh',
            name: 'Kibbeh',
            kcal: 300,
            proteinG: 15,
            carbG: 20,
            fatG: 12,
            source: MealSource.SEED,
            loggedAt: '2026-07-18T09:00:00.000Z',
          },
          {
            id: 'm-Manakish',
            name: 'Manakish',
            kcal: 300,
            proteinG: 15,
            carbG: 20,
            fatG: 12,
            source: MealSource.SEED,
            loggedAt: '2026-07-18T12:00:00.000Z',
          },
        ],
      });
      // a day with no meals is zero-filled and carries an empty meals array, not dropped
      expect(result.days[1]).toMatchObject({
        localDate: '2026-07-17',
        consumedKcal: 0,
        consumedProteinG: 0,
        consumedCarbG: 0,
        consumedFatG: 0,
        mealCount: 0,
        meals: [],
      });
    });

    it('returns nextBefore null when the page is shorter than the limit', async () => {
      repo.listHistory.mockResolvedValue([historyDay('2026-07-18')]);
      repo.sumMealsByLocalDate.mockResolvedValue([]);
      repo.listMealsByLocalDate.mockResolvedValue([]);

      const result = await service.getHistory('u1', { before: '2026-07-19', limit: 30 });

      expect(repo.listHistory).toHaveBeenCalledWith('u1', '2026-07-19', 30);
      expect(result.nextBefore).toBeNull();
    });
  });
});
