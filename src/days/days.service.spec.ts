import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ActivityLevel, Day, GoalPace, Prisma, Profile, Sex } from '@prisma/client';
import { computeBudget } from '../common/utils/mifflin';
import { DaysRepository } from './days.repository';
import { DaysService } from './days.service';

// Service tier: faked repository (rules/40). Proves the lazy-snapshot branches,
// the not_onboarded gate, and the concurrent-create (P2002) recovery.
describe('DaysService', () => {
  let service: DaysService;
  let repo: {
    findDay: jest.Mock;
    createDay: jest.Mock;
    updateDayBudget: jest.Mock;
    findProfileForUser: jest.Mock;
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
      createDay: jest.fn(),
      updateDayBudget: jest.fn(),
      findProfileForUser: jest.fn(),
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
      expect(repo.createDay).not.toHaveBeenCalled();
    });

    it("creates today's snapshot from the profile budget when missing", async () => {
      repo.findDay.mockResolvedValue(null);
      repo.findProfileForUser.mockResolvedValue(profile);
      const created = { ...existingDay, ...expectedBudget };
      repo.createDay.mockResolvedValue(created);

      const result = await service.ensureDay('u1', 'Asia/Beirut');

      expect(repo.createDay).toHaveBeenCalledWith(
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

    it('recovers from a concurrent create (P2002) by re-fetching the winner row', async () => {
      const raced = { ...existingDay };
      repo.findDay.mockResolvedValueOnce(null).mockResolvedValueOnce(raced);
      repo.findProfileForUser.mockResolvedValue(profile);
      repo.createDay.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicate', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      const result = await service.ensureDay('u1', 'Asia/Beirut');

      expect(result).toBe(raced);
      expect(repo.findDay).toHaveBeenCalledTimes(2);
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
      expect(repo.createDay).not.toHaveBeenCalled();
      expect(result).toBe(updated);
    });
  });
});
