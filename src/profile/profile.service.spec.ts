import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ActivityLevel, Day, GoalPace, Profile, Sex } from '@prisma/client';
import { DaysService } from '../days/days.service';
import { ProfileRepository } from './profile.repository';
import { ProfileService } from './profile.service';

// Service tier: faked repository + faked DaysService (rules/40 — never Prisma).
// Proves onboarding snapshots today, and that an edit recomputes today only.
describe('ProfileService', () => {
  let service: ProfileService;
  let repo: {
    find: jest.Mock;
    upsert: jest.Mock;
    markOnboarded: jest.Mock;
    getUserTimezone: jest.Mock;
  };
  let days: { ensureDay: jest.Mock; recomputeToday: jest.Mock };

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

  const answers = {
    age: 28,
    sex: Sex.MALE,
    heightCm: 175,
    weightKg: 72,
    activity: ActivityLevel.MODERATE,
    goalPace: GoalPace.MILD,
  };

  beforeEach(async () => {
    repo = {
      find: jest.fn(),
      upsert: jest.fn().mockResolvedValue(profile),
      markOnboarded: jest.fn().mockResolvedValue(undefined),
      getUserTimezone: jest.fn().mockResolvedValue('Asia/Beirut'),
    };
    days = {
      ensureDay: jest.fn().mockResolvedValue(day),
      recomputeToday: jest.fn().mockResolvedValue(day),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProfileService,
        { provide: ProfileRepository, useValue: repo },
        { provide: DaysService, useValue: days },
      ],
    }).compile();

    service = moduleRef.get(ProfileService);
  });

  describe('onboard', () => {
    it('persists answers, flags onboarded, and snapshots today via ensureDay', async () => {
      const result = await service.onboard('u1', answers);

      expect(repo.upsert).toHaveBeenCalledWith('u1', answers);
      expect(repo.markOnboarded).toHaveBeenCalledWith('u1', expect.any(Date));
      expect(days.ensureDay).toHaveBeenCalledWith('u1', 'Asia/Beirut');
      expect(days.recomputeToday).not.toHaveBeenCalled();
      expect(result).toEqual({
        budgetKcal: 2100,
        proteinTargetG: 150,
        carbTargetG: 210,
        fatTargetG: 70,
        localDate: '2026-07-19',
      });
    });
  });

  describe('getProfile', () => {
    it('returns the current answers', async () => {
      repo.find.mockResolvedValue(profile);
      expect(await service.getProfile('u1')).toEqual(answers);
    });

    it('throws profile_not_found when never onboarded', async () => {
      repo.find.mockResolvedValue(null);
      await expect(service.getProfile('u1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('updateProfile', () => {
    it('merges the patch, recomputes today only, and returns the new budget', async () => {
      repo.find.mockResolvedValue(profile);

      const result = await service.updateProfile('u1', { weightKg: 80 });

      expect(repo.upsert).toHaveBeenCalledWith('u1', { ...answers, weightKg: 80 });
      expect(days.recomputeToday).toHaveBeenCalledWith('u1', 'Asia/Beirut');
      expect(days.ensureDay).not.toHaveBeenCalled();
      expect(result.localDate).toBe('2026-07-19');
    });

    it('throws profile_not_found when never onboarded', async () => {
      repo.find.mockResolvedValue(null);
      await expect(service.updateProfile('u1', { weightKg: 80 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.upsert).not.toHaveBeenCalled();
    });
  });
});
