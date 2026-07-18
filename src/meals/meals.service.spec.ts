import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Day, Meal, MealSource, SeedFood } from '@prisma/client';
import { DaysService } from '../days/days.service';
import { GamificationService } from '../gamification/gamification.service';
import { TxClient, UnitOfWork } from '../prisma/unit-of-work';
import { CreateMealDto } from './dto/create-meal.dto';
import { MealsRepository } from './meals.repository';
import { MealsService } from './meals.service';
import { SeedFoodsService } from './seed-foods.service';

// Service tier: faked repositories + collaborators (rules/40 — never Prisma).
// Proves idempotent replay (incl. soft-deleted, never resurrected), the seed
// override at save (D10), verbatim relog with no re-match (D18), and soft delete.
describe('MealsService', () => {
  let service: MealsService;
  let repo: {
    createMeal: jest.Mock;
    findByClientRequestId: jest.Mock;
    findOwnedMeal: jest.Mock;
    softDelete: jest.Mock;
    listForDay: jest.Mock;
    findRecentDistinct: jest.Mock;
  };
  let days: { ensureDayForUser: jest.Mock; findDay: jest.Mock };
  let gamification: { awardMealXp: jest.Mock };
  let seedFoods: { match: jest.Mock };

  const tx = {} as TxClient;

  const day: Day = {
    id: 'day1',
    userId: 'u1',
    localDate: '2026-07-19',
    budgetKcal: 2100,
    proteinTargetG: 150,
    carbTargetG: 210,
    fatTargetG: 70,
    createdAt: new Date(),
  };

  function makeMeal(overrides: Partial<Meal> = {}): Meal {
    return {
      id: 'm1',
      userId: 'u1',
      dayId: 'day1',
      localDate: '2026-07-19',
      clientRequestId: 'req-1',
      name: 'Shawarma sandwich',
      kcal: 610,
      proteinG: 28,
      carbG: 52,
      fatG: 30,
      source: MealSource.SEED,
      seedFoodId: 'seed-shawarma',
      loggedAt: new Date('2026-07-19T09:00:00.000Z'),
      deletedAt: null,
      ...overrides,
    };
  }

  beforeEach(async () => {
    repo = {
      createMeal: jest.fn(),
      findByClientRequestId: jest.fn().mockResolvedValue(null),
      findOwnedMeal: jest.fn(),
      softDelete: jest.fn(),
      listForDay: jest.fn().mockResolvedValue([]),
      findRecentDistinct: jest.fn(),
    };
    days = {
      ensureDayForUser: jest.fn().mockResolvedValue({ day, timezone: 'Asia/Beirut' }),
      findDay: jest.fn().mockResolvedValue(day),
    };
    gamification = { awardMealXp: jest.fn().mockResolvedValue({ xpGranted: 10 }) };
    seedFoods = { match: jest.fn().mockResolvedValue(null) };
    const uow = {
      run: jest.fn((fn: (client: TxClient) => Promise<{ meal: Meal; xpGranted: number }>) =>
        fn(tx),
      ),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        MealsService,
        { provide: MealsRepository, useValue: repo },
        { provide: DaysService, useValue: days },
        { provide: GamificationService, useValue: gamification },
        { provide: SeedFoodsService, useValue: seedFoods },
        { provide: UnitOfWork, useValue: uow },
      ],
    }).compile();

    service = moduleRef.get(MealsService);
  });

  const baseDto: CreateMealDto = {
    clientRequestId: 'req-1',
    name: 'Shawarma sandwich',
    kcal: 999,
    proteinG: 1,
    carbG: 1,
    fatG: 1,
    source: MealSource.LLM,
  };

  describe('logMeal', () => {
    it('replays idempotently (incl. a soft-deleted meal) without re-writing or re-granting', async () => {
      const softDeleted = makeMeal({ deletedAt: new Date(), name: 'kibbeh' });
      repo.findByClientRequestId.mockResolvedValue(softDeleted);

      const result = await service.logMeal('u1', baseDto);

      expect(result.created).toBe(false);
      expect(result.xpGranted).toBe(0);
      expect(result.meal).toBe(softDeleted);
      expect(repo.createMeal).not.toHaveBeenCalled();
      expect(gamification.awardMealXp).not.toHaveBeenCalled();
    });

    it('overrides macros with the seed row at save time (D10)', async () => {
      const seed: SeedFood = {
        id: 'seed-shawarma',
        name: 'shawarma sandwich',
        aliases: ['shawarma'],
        kcal: 610,
        proteinG: 28,
        carbG: 52,
        fatG: 30,
        servingDesc: '1 sandwich',
        createdAt: new Date(),
      };
      seedFoods.match.mockResolvedValue(seed);
      const created = makeMeal();
      repo.createMeal.mockResolvedValue(created);
      repo.listForDay.mockResolvedValue([created]);

      const result = await service.logMeal('u1', baseDto);

      expect(repo.createMeal).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Shawarma sandwich',
          kcal: 610,
          proteinG: 28,
          carbG: 52,
          fatG: 30,
          source: MealSource.SEED,
          seedFoodId: 'seed-shawarma',
        }),
        tx,
      );
      expect(result.created).toBe(true);
      expect(result.xpGranted).toBe(10);
      expect(result.today.consumedKcal).toBe(610);
    });

    it('keeps the client macros as MANUAL when no seed matches', async () => {
      seedFoods.match.mockResolvedValue(null);
      const created = makeMeal({ source: MealSource.MANUAL, seedFoodId: null, kcal: 999 });
      repo.createMeal.mockResolvedValue(created);
      repo.listForDay.mockResolvedValue([created]);

      await service.logMeal('u1', { ...baseDto, source: undefined });

      expect(repo.createMeal).toHaveBeenCalledWith(
        expect.objectContaining({ kcal: 999, source: MealSource.MANUAL, seedFoodId: null }),
        tx,
      );
    });
  });

  describe('relogMeal', () => {
    it('copies the source meal verbatim and skips seed re-matching (D18)', async () => {
      const source = makeMeal({ id: 'src', clientRequestId: 'old' });
      repo.findOwnedMeal.mockResolvedValue(source);
      const created = makeMeal({ id: 'new', clientRequestId: 'req-2' });
      repo.createMeal.mockResolvedValue(created);
      repo.listForDay.mockResolvedValue([created]);

      const result = await service.relogMeal('u1', 'src', { clientRequestId: 'req-2' });

      expect(seedFoods.match).not.toHaveBeenCalled();
      expect(repo.createMeal).toHaveBeenCalledWith(
        expect.objectContaining({
          clientRequestId: 'req-2',
          name: source.name,
          kcal: source.kcal,
          proteinG: source.proteinG,
          carbG: source.carbG,
          fatG: source.fatG,
          source: source.source,
          seedFoodId: source.seedFoodId,
        }),
        tx,
      );
      expect(result.created).toBe(true);
    });

    it('404s when the source meal is absent or foreign (rules/20 — 404, not 403)', async () => {
      repo.findOwnedMeal.mockResolvedValue(null);

      await expect(
        service.relogMeal('u1', 'missing', { clientRequestId: 'req-2' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.createMeal).not.toHaveBeenCalled();
    });
  });

  describe('deleteMeal', () => {
    it('soft-deletes and returns { deleted: true }', async () => {
      repo.softDelete.mockResolvedValue(true);
      expect(await service.deleteMeal('u1', 'm1')).toEqual({ deleted: true });
      expect(repo.softDelete).toHaveBeenCalledWith('u1', 'm1', expect.any(Date));
    });

    it('404s when the meal is not owned or already deleted', async () => {
      repo.softDelete.mockResolvedValue(false);
      await expect(service.deleteMeal('u1', 'm1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
