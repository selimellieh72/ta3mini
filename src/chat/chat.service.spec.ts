import { Test } from '@nestjs/testing';
import {
  ChatActionType,
  ChatMessage,
  ChatRole,
  ChatThread,
  Day,
  Meal,
  MealSource,
  SeedFood,
} from '@prisma/client';
import { DaysService } from '../days/days.service';
import { GamificationService } from '../gamification/gamification.service';
import { LLM_CLIENT, LlmUnavailableError } from '../llm/llm.types';
import { MealsService } from '../meals/meals.service';
import { SeedFoodsService } from '../meals/seed-foods.service';
import { TxClient, UnitOfWork } from '../prisma/unit-of-work';
import { ChatRepository } from './chat.repository';
import { ChatService } from './chat.service';
import { SYSTEM_PROMPT_V1 } from './system-prompt';
import { FakeLlmClient, LlmScriptEntry } from '../../test/fakes/fake-llm.client';

// Service tier (ARCHITECTURE §9 row: seed override, clarify-once, invalid-JSON →
// 503): faked repository + collaborators (rules/40 — never Prisma), FakeLlmClient
// injected via the LLM_CLIENT token. The two-transaction turn (D16) is exercised
// by a UnitOfWork stub that runs each callback with a fake tx.
describe('ChatService', () => {
  // The repo is fully mocked, so the tx value itself is never inspected — but it
  // must be the SAME reference the service threads through, for the call asserts.
  const tx = {} as TxClient;

  const thread: ChatThread = {
    id: 'thread1',
    userId: 'u1',
    localDate: '2026-07-19',
    createdAt: new Date('2026-07-19T00:00:00.000Z'),
  };

  const day: Day = {
    id: 'day1',
    userId: 'u1',
    localDate: '2026-07-19',
    budgetKcal: 2000,
    proteinTargetG: 150,
    carbTargetG: 210,
    fatTargetG: 70,
    createdAt: new Date(),
  };

  function makeMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
    return {
      id: 'msg1',
      threadId: 'thread1',
      role: ChatRole.USER,
      content: 'hi',
      actionType: null,
      actionData: null,
      createdAt: new Date('2026-07-19T09:00:00.000Z'),
      ...overrides,
    };
  }

  function makeSeed(overrides: Partial<SeedFood> = {}): SeedFood {
    return {
      id: 'seed-shawarma',
      name: 'shawarma sandwich',
      aliases: ['shawarma'],
      kcal: 610,
      proteinG: 28,
      carbG: 52,
      fatG: 30,
      servingDesc: '1 sandwich',
      createdAt: new Date(),
      ...overrides,
    };
  }

  function makeMeal(kcal: number): Meal {
    return {
      id: 'm1',
      userId: 'u1',
      dayId: 'day1',
      localDate: '2026-07-19',
      clientRequestId: 'req-1',
      name: 'Coffee',
      kcal,
      proteinG: 0,
      carbG: 0,
      fatG: 0,
      source: MealSource.MANUAL,
      seedFoodId: null,
      loggedAt: new Date('2026-07-19T08:00:00.000Z'),
      deletedAt: null,
    };
  }

  interface RepoMock {
    getOrCreateThread: jest.Mock;
    acquireThreadLock: jest.Mock;
    appendMessage: jest.Mock;
    lastMessages: jest.Mock;
    lastAssistantAction: jest.Mock;
  }

  interface Harness {
    service: ChatService;
    llm: FakeLlmClient;
    repo: RepoMock;
    days: { ensureDayForUser: jest.Mock };
    meals: { listForDay: jest.Mock };
    seedFoods: { match: jest.Mock };
    gamification: { registerChatActivity: jest.Mock };
  }

  async function setup(script: LlmScriptEntry[]): Promise<Harness> {
    const repo: RepoMock = {
      getOrCreateThread: jest.fn().mockResolvedValue(thread),
      acquireThreadLock: jest.fn().mockResolvedValue(undefined),
      appendMessage: jest.fn().mockResolvedValue(makeMessage()),
      lastMessages: jest.fn().mockResolvedValue([]),
      lastAssistantAction: jest.fn().mockResolvedValue(null),
    };
    const days = {
      ensureDayForUser: jest.fn().mockResolvedValue({ day, timezone: 'Asia/Beirut' }),
    };
    const meals = { listForDay: jest.fn().mockResolvedValue([]) };
    const seedFoods = { match: jest.fn().mockResolvedValue(null) };
    const gamification = {
      registerChatActivity: jest.fn().mockResolvedValue({ xpGranted: 5 }),
    };
    const llm = new FakeLlmClient(script);
    // Real generic stub (not a jest.fn) so both transactions' distinct return
    // types stay inferred, and the callback always runs with the fake tx (D16).
    const uow = {
      run: <T>(fn: (client: TxClient) => Promise<T>): Promise<T> => fn(tx),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: ChatRepository, useValue: repo },
        { provide: DaysService, useValue: days },
        { provide: MealsService, useValue: meals },
        { provide: SeedFoodsService, useValue: seedFoods },
        { provide: GamificationService, useValue: gamification },
        { provide: UnitOfWork, useValue: uow },
        { provide: LLM_CLIENT, useValue: llm },
      ],
    }).compile();

    return {
      service: moduleRef.get(ChatService),
      llm,
      repo,
      days,
      meals,
      seedFoods,
      gamification,
    };
  }

  it('log_meal: returns the proposal and persists an assistant message with actionType/actionData', async () => {
    const logMeal = {
      action: 'log_meal',
      assistant_text: 'Got it — logging your fattoush.',
      meal: { name: 'Grandma fattoush', kcal: 300, protein_g: 8, carb_g: 20, fat_g: 15 },
    };
    const { service, repo } = await setup([{ json: logMeal }]);

    const result = await service.handleMessage('u1', 'I ate fattoush');

    expect(result.action).toEqual(logMeal);
    // tx1 persisted the USER message (survives an LLM failure, US-13 AC3).
    expect(repo.appendMessage).toHaveBeenNthCalledWith(
      1,
      'thread1',
      ChatRole.USER,
      'I ate fattoush',
      null,
      undefined,
      tx,
    );
    // tx2 persisted the ASSISTANT message with the resolved action.
    expect(repo.appendMessage).toHaveBeenNthCalledWith(
      2,
      'thread1',
      ChatRole.ASSISTANT,
      'Got it — logging your fattoush.',
      ChatActionType.LOG_MEAL,
      { meal: logMeal.meal, seedMatched: false },
      tx,
    );
    expect(repo.acquireThreadLock).toHaveBeenCalledWith(tx, 'thread1');
  });

  it('seed precedence: overwrites the model macros with the seed row and records source SEED', async () => {
    const logMeal = {
      action: 'log_meal',
      assistant_text: 'Logging your shawarma.',
      meal: { name: 'shawarma sandwich', kcal: 999, protein_g: 1, carb_g: 1, fat_g: 1 },
    };
    const { service, repo, seedFoods } = await setup([{ json: logMeal }]);
    seedFoods.match.mockResolvedValue(makeSeed());

    const result = await service.handleMessage('u1', 'ate a shawarma');

    expect(seedFoods.match).toHaveBeenCalledWith('shawarma sandwich');
    expect(result.action).toEqual({
      action: 'log_meal',
      assistant_text: 'Logging your shawarma.',
      meal: { name: 'shawarma sandwich', kcal: 610, protein_g: 28, carb_g: 52, fat_g: 30 },
    });
    expect(repo.appendMessage).toHaveBeenNthCalledWith(
      2,
      'thread1',
      ChatRole.ASSISTANT,
      'Logging your shawarma.',
      ChatActionType.LOG_MEAL,
      {
        meal: { name: 'shawarma sandwich', kcal: 610, protein_g: 28, carb_g: 52, fat_g: 30 },
        seedMatched: true,
        seedFoodId: 'seed-shawarma',
      },
      tx,
    );
  });

  it('clarify-once (D15): a second clarify today is converted into a seed-matched log_meal from its fallback', async () => {
    const clarify = {
      action: 'clarify',
      assistant_text: 'Quick question —',
      question: 'Fried or baked?',
      fallback_meal: { name: 'Fried kibbeh', kcal: 999, protein_g: 1, carb_g: 1, fat_g: 1 },
    };
    const { service, repo, seedFoods } = await setup([{ json: clarify }]);
    // The last assistant action today was already a clarify → spend the budget.
    repo.lastAssistantAction.mockResolvedValue(ChatActionType.CLARIFY);
    seedFoods.match.mockResolvedValue(
      makeSeed({
        id: 'seed-kibbeh',
        name: 'kibbeh',
        aliases: ['kibbe'],
        kcal: 280,
        proteinG: 12,
        carbG: 20,
        fatG: 17,
      }),
    );

    const result = await service.handleMessage('u1', 'the kibbeh one');

    expect(repo.lastAssistantAction).toHaveBeenCalledWith('thread1', tx);
    expect(seedFoods.match).toHaveBeenCalledWith('Fried kibbeh');
    expect(result.action).toEqual({
      action: 'log_meal',
      assistant_text: 'Quick question —',
      meal: { name: 'Fried kibbeh', kcal: 280, protein_g: 12, carb_g: 20, fat_g: 17 },
    });
    expect(repo.appendMessage).toHaveBeenNthCalledWith(
      2,
      'thread1',
      ChatRole.ASSISTANT,
      'Quick question —',
      ChatActionType.LOG_MEAL,
      {
        meal: { name: 'Fried kibbeh', kcal: 280, protein_g: 12, carb_g: 20, fat_g: 17 },
        seedMatched: true,
        seedFoodId: 'seed-kibbeh',
      },
      tx,
    );
  });

  it('clarify-once: the FIRST clarify today passes through unchanged (no seed match)', async () => {
    const clarify = {
      action: 'clarify',
      assistant_text: 'Quick question —',
      question: 'Fried or baked?',
      fallback_meal: { name: 'Fried kibbeh', kcal: 290, protein_g: 12, carb_g: 20, fat_g: 17 },
    };
    const { service, repo, seedFoods } = await setup([{ json: clarify }]);
    // No prior assistant action today (default null) → clarify is allowed.

    const result = await service.handleMessage('u1', 'I had kibbeh');

    expect(result.action).toEqual(clarify);
    expect(seedFoods.match).not.toHaveBeenCalled();
    expect(repo.appendMessage).toHaveBeenNthCalledWith(
      2,
      'thread1',
      ChatRole.ASSISTANT,
      'Quick question —',
      ChatActionType.CLARIFY,
      { question: 'Fried or baked?', fallback_meal: clarify.fallback_meal },
      tx,
    );
  });

  it('invalid JSON: one repair retry then still invalid → LlmUnavailableError (503)', async () => {
    const { service, llm, repo, gamification } = await setup([
      { raw: 'not json at all' },
      { raw: '{ still broken' },
    ]);

    await expect(service.handleMessage('u1', 'gibberish in')).rejects.toBeInstanceOf(
      LlmUnavailableError,
    );

    // Exactly one repair retry ran (two completions total).
    expect(llm.calls).toHaveLength(2);
    // The retry re-sent the context with the repair instruction appended.
    expect(llm.calls[1]).toEqual([
      { role: 'system', content: SYSTEM_PROMPT_V1 },
      { role: 'system', content: "User's remaining budget today: 2000 kcal" },
      { role: 'system', content: expect.stringContaining('valid JSON') },
    ]);
    // tx1 committed the USER message; tx2 never ran, so no assistant persist / XP.
    expect(repo.appendMessage).toHaveBeenCalledTimes(1);
    expect(gamification.registerChatActivity).not.toHaveBeenCalled();
  });

  it('transport failure from the client propagates as-is, with no repair retry', async () => {
    const { service, llm, repo } = await setup([{ error: true }]);

    await expect(service.handleMessage('u1', 'anything')).rejects.toBeInstanceOf(
      LlmUnavailableError,
    );

    // A thrown complete() is not a parse failure — the repair rule never fires.
    expect(llm.calls).toHaveLength(1);
    expect(repo.appendMessage).toHaveBeenCalledTimes(1);
  });

  it('suggest_options passes through and is persisted with SUGGEST_OPTIONS actionData', async () => {
    const suggest = {
      action: 'suggest_options',
      assistant_text: 'Three that fit:',
      options: [
        { name: 'Grilled chicken fattoush', kcal: 520, protein_g: 45, carb_g: 30, fat_g: 22 },
        { name: 'Labneh wrap', kcal: 300, protein_g: 12, carb_g: 30, fat_g: 14 },
      ],
    };
    const { service, repo, seedFoods } = await setup([{ json: suggest }]);

    const result = await service.handleMessage('u1', 'what should I eat?');

    expect(result.action).toEqual(suggest);
    expect(seedFoods.match).not.toHaveBeenCalled();
    expect(repo.appendMessage).toHaveBeenNthCalledWith(
      2,
      'thread1',
      ChatRole.ASSISTANT,
      'Three that fit:',
      ChatActionType.SUGGEST_OPTIONS,
      { options: suggest.options },
      tx,
    );
  });

  it('off_topic passes through and is persisted with null actionData', async () => {
    const offTopic = {
      action: 'off_topic',
      assistant_text: "I'm your food buddy — let's keep it about meals",
    };
    const { service, repo } = await setup([{ json: offTopic }]);

    const result = await service.handleMessage('u1', 'who won the match?');

    expect(result.action).toEqual(offTopic);
    expect(repo.appendMessage).toHaveBeenNthCalledWith(
      2,
      'thread1',
      ChatRole.ASSISTANT,
      "I'm your food buddy — let's keep it about meals",
      ChatActionType.OFF_TOPIC,
      undefined,
      tx,
    );
  });

  it('context: system prompt first, last ≤10 messages, remaining-kcal line, no double-appended user message', async () => {
    const logMeal = {
      action: 'log_meal',
      assistant_text: 'Logging it.',
      meal: { name: 'Shawarma', kcal: 300, protein_g: 8, carb_g: 20, fat_g: 15 },
    };
    const { service, llm, repo, meals } = await setup([{ json: logMeal }]);
    // `recent` already ENDS with the just-persisted user message (the repo returns
    // it) — the service must not append it a second time.
    const recent: ChatMessage[] = [
      makeMessage({ id: '1', role: ChatRole.USER, content: 'morning' }),
      makeMessage({
        id: '2',
        role: ChatRole.ASSISTANT,
        content: 'logged your coffee',
        actionType: ChatActionType.LOG_MEAL,
      }),
      makeMessage({ id: '3', role: ChatRole.USER, content: 'I ate shawarma' }),
    ];
    repo.lastMessages.mockResolvedValue(recent);
    // Budget 2000 − 500 consumed = 1500 remaining.
    meals.listForDay.mockResolvedValue([makeMeal(500)]);

    await service.handleMessage('u1', 'I ate shawarma');

    // Only the last ≤10 of today's thread are requested (CONTEXT_LIMIT).
    expect(repo.lastMessages).toHaveBeenCalledWith('thread1', 10, tx);
    // Exactly: system prompt first + the 3 recent messages (in order) + the
    // remaining-kcal line. The user message 'I ate shawarma' appears ONCE — it is
    // the tail of `recent`, never re-appended.
    expect(llm.calls[0]).toEqual([
      { role: 'system', content: SYSTEM_PROMPT_V1 },
      { role: 'user', content: 'morning' },
      { role: 'assistant', content: 'logged your coffee' },
      { role: 'user', content: 'I ate shawarma' },
      { role: 'system', content: "User's remaining budget today: 1500 kcal" },
    ]);
  });
});
