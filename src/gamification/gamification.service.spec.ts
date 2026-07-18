import { Test } from '@nestjs/testing';
import { Prisma, Quest } from '@prisma/client';
import { TxClient, UnitOfWork } from '../prisma/unit-of-work';
import { GamificationRepository } from './gamification.repository';
import { GamificationService, MEAL_XP } from './gamification.service';

// Service tier: faked repository (rules/40 — never Prisma). Proves the P2002
// no-op, the completedAt-guarded single bonus grant, LOG_BREAKFAST's noon gate,
// and that every granted amount is positive (rules/10 #3).
describe('GamificationService', () => {
  let service: GamificationService;
  let repo: {
    createXpEvent: jest.Mock;
    incrementXpTotal: jest.Mock;
    getXpTotal: jest.Mock;
    xpTodayFor: jest.Mock;
    findActiveQuests: jest.Mock;
    ensureQuestStates: jest.Mock;
    advanceQuestProgress: jest.Mock;
    markQuestCompleteIfReached: jest.Mock;
    getQuestStates: jest.Mock;
  };

  const tx = {} as TxClient;

  const log3: Quest = {
    id: 'q-log3',
    code: 'LOG_3',
    title: 'Log 3 meals',
    description: 'Log 3 meals today.',
    targetCount: 3,
    xpReward: 20,
    active: true,
  };

  const breakfast: Quest = {
    id: 'q-breakfast',
    code: 'LOG_BREAKFAST',
    title: 'Log breakfast',
    description: 'Log your first meal of the day.',
    targetCount: 1,
    xpReward: 10,
    active: true,
  };

  beforeEach(async () => {
    repo = {
      createXpEvent: jest.fn().mockResolvedValue(undefined),
      incrementXpTotal: jest.fn().mockResolvedValue(undefined),
      getXpTotal: jest.fn().mockResolvedValue(0),
      xpTodayFor: jest.fn().mockResolvedValue(0),
      findActiveQuests: jest.fn().mockResolvedValue([]),
      ensureQuestStates: jest.fn().mockResolvedValue(undefined),
      advanceQuestProgress: jest.fn().mockResolvedValue(undefined),
      markQuestCompleteIfReached: jest.fn().mockResolvedValue(false),
      getQuestStates: jest.fn().mockResolvedValue([]),
    };
    const uow = {
      run: jest.fn((fn: (client: TxClient) => Promise<number>) => fn(tx)),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        GamificationService,
        { provide: GamificationRepository, useValue: repo },
        { provide: UnitOfWork, useValue: uow },
      ],
    }).compile();

    service = moduleRef.get(GamificationService);
  });

  describe('awardMealXp', () => {
    it('is a no-op returning 0 when the meal_logged grant already exists (P2002, D9)', async () => {
      repo.createXpEvent.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('duplicate', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      const result = await service.awardMealXp('u1', 'm1', '2026-07-19', 8, tx);

      expect(result).toEqual({ xpGranted: 0 });
      expect(repo.incrementXpTotal).not.toHaveBeenCalled();
      expect(repo.advanceQuestProgress).not.toHaveBeenCalled();
    });

    it('grants meal XP + the quest bonus once when a quest crosses its target', async () => {
      repo.findActiveQuests.mockResolvedValue([log3]);
      repo.markQuestCompleteIfReached.mockResolvedValue(true);

      const result = await service.awardMealXp('u1', 'm1', '2026-07-19', 8, tx);

      expect(result).toEqual({ xpGranted: MEAL_XP + log3.xpReward });
      // meal_logged (10) + quest_complete:LOG_3 (20), both positive.
      expect(repo.createXpEvent).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ mealId: 'm1', amount: MEAL_XP, reason: 'meal_logged' }),
        tx,
      );
      expect(repo.createXpEvent).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          mealId: null,
          amount: log3.xpReward,
          reason: 'quest_complete:LOG_3',
        }),
        tx,
      );
      expect(repo.incrementXpTotal).toHaveBeenCalledWith('u1', log3.xpReward, tx);
    });

    it('grants no bonus when the completedAt guard reports the quest was not just completed', async () => {
      repo.findActiveQuests.mockResolvedValue([log3]);
      repo.markQuestCompleteIfReached.mockResolvedValue(false);

      const result = await service.awardMealXp('u1', 'm1', '2026-07-19', 8, tx);

      expect(result).toEqual({ xpGranted: MEAL_XP });
      expect(repo.createXpEvent).toHaveBeenCalledTimes(1);
      expect(repo.createXpEvent).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'meal_logged' }),
        tx,
      );
    });

    it('advances LOG_BREAKFAST for a pre-noon meal', async () => {
      repo.findActiveQuests.mockResolvedValue([breakfast]);
      repo.markQuestCompleteIfReached.mockResolvedValue(true);

      const result = await service.awardMealXp('u1', 'm1', '2026-07-19', 8, tx);

      expect(repo.advanceQuestProgress).toHaveBeenCalledWith(
        'u1',
        breakfast.id,
        '2026-07-19',
        1,
        tx,
      );
      expect(result).toEqual({ xpGranted: MEAL_XP + breakfast.xpReward });
    });

    it('does not advance LOG_BREAKFAST for a post-noon meal', async () => {
      repo.findActiveQuests.mockResolvedValue([breakfast]);

      const result = await service.awardMealXp('u1', 'm1', '2026-07-19', 13, tx);

      expect(repo.advanceQuestProgress).not.toHaveBeenCalled();
      expect(result).toEqual({ xpGranted: MEAL_XP });
    });

    it('only ever grants positive amounts (rules/10 #3)', async () => {
      repo.findActiveQuests.mockResolvedValue([log3, breakfast]);
      repo.markQuestCompleteIfReached.mockResolvedValue(true);

      await service.awardMealXp('u1', 'm1', '2026-07-19', 8, tx);

      for (const call of repo.createXpEvent.mock.calls) {
        expect(call[0].amount).toBeGreaterThan(0);
      }
      for (const call of repo.incrementXpTotal.mock.calls) {
        expect(call[1]).toBeGreaterThan(0);
      }
    });
  });

  describe('getDayState', () => {
    it('provisions active quests then returns capped progress + completed flags', async () => {
      repo.findActiveQuests.mockResolvedValue([log3]);
      repo.getQuestStates.mockResolvedValue([
        { progress: 5, completedAt: new Date(), quest: log3 },
      ]);
      repo.xpTodayFor.mockResolvedValue(30);
      repo.getXpTotal.mockResolvedValue(1240);

      const state = await service.getDayState('u1', '2026-07-19');

      expect(repo.ensureQuestStates).toHaveBeenCalledWith('u1', '2026-07-19', [log3.id]);
      expect(state).toEqual({
        xpToday: 30,
        xpTotal: 1240,
        quests: [
          {
            code: 'LOG_3',
            title: 'Log 3 meals',
            progress: 3, // capped at targetCount
            targetCount: 3,
            completed: true,
            xpReward: 20,
          },
        ],
      });
    });
  });

  describe('registerChatActivity', () => {
    it('advances USE_CHAT in its own transaction and grants the bonus once', async () => {
      const useChat: Quest = {
        id: 'q-chat',
        code: 'USE_CHAT',
        title: 'Chat with your food buddy',
        description: 'Send a message in chat today.',
        targetCount: 1,
        xpReward: 10,
        active: true,
      };
      repo.findActiveQuests.mockResolvedValue([useChat]);
      repo.markQuestCompleteIfReached.mockResolvedValue(true);

      const result = await service.registerChatActivity('u1', '2026-07-19');

      expect(repo.advanceQuestProgress).toHaveBeenCalledWith('u1', useChat.id, '2026-07-19', 1, tx);
      expect(result).toEqual({ xpGranted: useChat.xpReward });
    });
  });
});
