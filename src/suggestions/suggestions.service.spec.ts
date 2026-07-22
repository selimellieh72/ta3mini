import { Test } from '@nestjs/testing';
import { Day } from '@prisma/client';
import { FakeLlmClient, LlmScriptEntry } from '../../test/fakes/fake-llm.client';
import { DaysService } from '../days/days.service';
import { LLM_CLIENT, LlmUnavailableError } from '../llm/llm.types';
import { MealsService } from '../meals/meals.service';
import { SuggestionsRepository } from './suggestions.repository';
import { SuggestionsService } from './suggestions.service';

// Service tier: faked repository + collaborators + FakeLlmClient (rules/30/40 —
// never Prisma). Proves the cache short-circuit (LLM untouched), lazy generate +
// cache, the one repair retry → 503 on unparseable output (D14), and zod
// rejection of well-formed-JSON but out-of-protocol payloads.
describe('SuggestionsService', () => {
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

  let repo: { findCard: jest.Mock; createCard: jest.Mock };
  let days: { ensureDayForUser: jest.Mock };
  let meals: { listForDay: jest.Mock };

  async function build(
    script: LlmScriptEntry[],
  ): Promise<{ service: SuggestionsService; llm: FakeLlmClient }> {
    const llm = new FakeLlmClient(script);
    repo = {
      findCard: jest.fn().mockResolvedValue(null),
      createCard: jest.fn().mockResolvedValue(undefined),
    };
    days = { ensureDayForUser: jest.fn().mockResolvedValue({ day, timezone: 'Asia/Beirut' }) };
    meals = { listForDay: jest.fn().mockResolvedValue([]) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        SuggestionsService,
        { provide: SuggestionsRepository, useValue: repo },
        { provide: DaysService, useValue: days },
        { provide: MealsService, useValue: meals },
        { provide: LLM_CLIENT, useValue: llm },
      ],
    }).compile();

    return { service: moduleRef.get(SuggestionsService), llm };
  }

  it('returns the cached card and never calls the LLM on a cache hit', async () => {
    const { service, llm } = await build([]);
    repo.findCard.mockResolvedValue({
      id: 's1',
      userId: 'u1',
      localDate: '2026-07-19',
      payload: { text: 'Cached idea', meal: { name: 'Fattoush', kcal: 180 } },
      createdAt: new Date(),
    });

    const card = await service.getDailyCard('u1');

    expect(card).toEqual({ text: 'Cached idea', meal: { name: 'Fattoush', kcal: 180 } });
    expect(llm.calls).toHaveLength(0);
    expect(repo.createCard).not.toHaveBeenCalled();
    expect(meals.listForDay).not.toHaveBeenCalled();
  });

  it('generates a card via the LLM and caches it on a cache miss', async () => {
    const generated = {
      text: 'You have room for a light dinner.',
      meal: { name: 'Grilled chicken with fattoush', kcal: 520 },
    };
    const { service, llm } = await build([{ json: generated }]);

    const card = await service.getDailyCard('u1');

    expect(card).toEqual(generated);
    expect(llm.calls).toHaveLength(1);
    expect(repo.createCard).toHaveBeenCalledWith('u1', '2026-07-19', {
      text: generated.text,
      meal: { name: 'Grilled chicken with fattoush', kcal: 520 },
    });
  });

  it('caches a text-only card (meal omitted) without a meal field', async () => {
    const generated = { text: 'You are right on track — nothing specific needed right now.' };
    const { service } = await build([{ json: generated }]);

    const card = await service.getDailyCard('u1');

    expect(card).toEqual({ text: generated.text });
    expect(repo.createCard).toHaveBeenCalledWith('u1', '2026-07-19', { text: generated.text });
  });

  it('retries once on unparseable output, then surfaces llm_unavailable (D14)', async () => {
    const { service, llm } = await build([{ raw: 'not json' }, { raw: 'still not json' }]);

    await expect(service.getDailyCard('u1')).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(llm.calls).toHaveLength(2);
    expect(repo.createCard).not.toHaveBeenCalled();
  });

  it('rejects well-formed JSON that is out of protocol, then 503s after the repair retry', async () => {
    // Valid JSON, wrong shape: a chat-style log_meal, then a card missing "text".
    const { service, llm } = await build([
      { json: { action: 'log_meal', meal: { name: 'x', kcal: 500 } } },
      { json: { meal: { name: 'x', kcal: 500 } } },
    ]);

    await expect(service.getDailyCard('u1')).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(llm.calls).toHaveLength(2);
    expect(repo.createCard).not.toHaveBeenCalled();
  });

  // peekDailyCard is the DB-only read GET /home uses (rules/20): cache-only, never
  // the LLM, never a 503. It returns the cached card or null (miss or corruption).
  describe('peekDailyCard', () => {
    it('returns the cached card without ever calling the LLM', async () => {
      const { service, llm } = await build([]);
      repo.findCard.mockResolvedValue({
        id: 's1',
        userId: 'u1',
        localDate: '2026-07-19',
        payload: { text: 'Cached idea', meal: { name: 'Fattoush', kcal: 180 } },
        createdAt: new Date(),
      });

      const card = await service.peekDailyCard('u1');

      expect(card).toEqual({ text: 'Cached idea', meal: { name: 'Fattoush', kcal: 180 } });
      expect(llm.calls).toHaveLength(0);
      expect(repo.createCard).not.toHaveBeenCalled();
      expect(meals.listForDay).not.toHaveBeenCalled();
    });

    it('returns null on an empty cache without calling the LLM', async () => {
      const { service, llm } = await build([]);
      // repo.findCard defaults to null (empty cache).

      const card = await service.peekDailyCard('u1');

      expect(card).toBeNull();
      expect(llm.calls).toHaveLength(0);
      expect(repo.createCard).not.toHaveBeenCalled();
    });

    it('returns null on a corrupt cached payload — never regenerates', async () => {
      const { service, llm } = await build([]);
      repo.findCard.mockResolvedValue({
        id: 's1',
        userId: 'u1',
        localDate: '2026-07-19',
        payload: { meal: { name: 'x', kcal: 500 } }, // missing "text": out of protocol
        createdAt: new Date(),
      });

      const card = await service.peekDailyCard('u1');

      expect(card).toBeNull();
      expect(llm.calls).toHaveLength(0);
      expect(repo.createCard).not.toHaveBeenCalled();
    });
  });
});
