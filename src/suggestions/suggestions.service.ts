import { Inject, Injectable } from '@nestjs/common';
import { Meal, Prisma } from '@prisma/client';
import { computeRing, sumConsumed } from '../common/utils/ring';
import { DaysService } from '../days/days.service';
import { LLM_CLIENT, LlmClient, LlmMessage, LlmUnavailableError } from '../llm/llm.types';
import { MealsService } from '../meals/meals.service';
import { SUGGESTION_PROMPT_V1 } from './suggestion-prompt';
import { parseSuggestionCard, SuggestionCard, suggestionCardSchema } from './suggestion-protocol';
import { SuggestionsRepository } from './suggestions.repository';

const REPAIR_INSTRUCTION =
  'Your previous reply was not valid JSON matching the schema. Reply again with ONLY valid JSON.';

// The daily suggestion card (US-08, rules/00/30). Regenerates lazily per local
// day (D4): the cached card serves the LLM-dead case; only a cache miss speaks to
// the model. Holds no raw Prisma calls — the repository owns queries — and reads
// today's budget + meals through the imported feature services (allowed edges §3).
@Injectable()
export class SuggestionsService {
  constructor(
    private readonly repo: SuggestionsRepository,
    private readonly days: DaysService,
    private readonly meals: MealsService,
    @Inject(LLM_CLIENT) private readonly llm: LlmClient,
  ) {}

  /**
   * Today's suggestion card (§7 — invoked from GET /suggestions/daily and home's
   * composite load). Cache hit → the stored payload, LLM untouched. Cache miss →
   * build a small prompt from the remaining budget + today's meals, call the LLM,
   * validate (one repair retry, then LlmUnavailableError → 503, D14), and cache.
   */
  async getDailyCard(userId: string): Promise<SuggestionCard> {
    const { day } = await this.days.ensureDayForUser(userId);
    const cached = await this.repo.findCard(userId, day.localDate);
    if (cached) {
      const stored = parseStoredCard(cached.payload);
      if (stored) {
        return stored;
      }
    }
    const meals = await this.meals.listForDay(userId, day.localDate);
    const remainingKcal = computeRing(day.budgetKcal, sumConsumed(meals).kcal).remainingKcal;
    const card = await this.completeAndParse(buildContext(remainingKcal, meals));
    return this.cacheCard(userId, day.localDate, card);
  }

  /**
   * Today's cached card, or null — the DB-only read GET /home relies on (rules/20:
   * home is the single composite load, no LLM calls, target < 200 ms). Reads the
   * cache ONLY: never touches LLM_CLIENT, never generates, never throws 503.
   * A missing OR malformed cached payload re-validates to null (the guard lives
   * here so home degrades to a null card instead of 500ing); generation stays in
   * getDailyCard, reached only via GET /suggestions/daily.
   */
  async peekDailyCard(userId: string): Promise<SuggestionCard | null> {
    const { day } = await this.days.ensureDayForUser(userId);
    const cached = await this.repo.findCard(userId, day.localDate);
    return cached ? parseStoredCard(cached.payload) : null;
  }

  // Parse the completion; on invalid JSON/schema, append the repair instruction
  // and try ONCE more; still invalid → 503 (D14). A reachable model that can't
  // speak the protocol is unavailable for our purposes. A transport failure from
  // complete() propagates as LlmUnavailableError too.
  private async completeAndParse(messages: LlmMessage[]): Promise<SuggestionCard> {
    const first = parseSuggestionCard(await this.llm.complete(messages));
    if (first.ok) {
      return first.card;
    }
    const repaired: LlmMessage[] = [...messages, { role: 'system', content: REPAIR_INSTRUCTION }];
    const second = parseSuggestionCard(await this.llm.complete(repaired));
    if (second.ok) {
      return second.card;
    }
    throw new LlmUnavailableError();
  }

  // Cache the freshly generated card, tolerating a concurrent generation that
  // wins the (userId, localDate) unique key first (P2002): the loser re-reads and
  // returns the winner's card so both callers see one stable card (mirrors chat's
  // getOrCreateThread race handling).
  private async cacheCard(
    userId: string,
    localDate: string,
    card: SuggestionCard,
  ): Promise<SuggestionCard> {
    try {
      await this.repo.createCard(userId, localDate, toPayload(card));
      return card;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const raced = await this.repo.findCard(userId, localDate);
        const stored = raced ? parseStoredCard(raced.payload) : null;
        if (stored) {
          return stored;
        }
      }
      throw error;
    }
  }
}

// The small prompt: the versioned system prompt + one line of today's context
// (remaining budget + meals logged so far). Kept minimal per the task.
function buildContext(remainingKcal: number, meals: Meal[]): LlmMessage[] {
  const logged =
    meals.length === 0 ? 'nothing yet' : meals.map((m) => `${m.name} (${m.kcal} kcal)`).join(', ');
  return [
    { role: 'system', content: SUGGESTION_PROMPT_V1 },
    {
      role: 'user',
      content: `Remaining calorie budget for the rest of today: ${remainingKcal} kcal. Meals logged so far today: ${logged}. Suggest one thing to eat next.`,
    },
  ];
}

// Re-validate a stored payload through the same schema — the only rules/40-clean
// way to type a Prisma.JsonValue back into a SuggestionCard without a cast. Our
// own writes always validate, so this only ever fails on external corruption
// (treated as a cache miss by the caller).
function parseStoredCard(payload: Prisma.JsonValue): SuggestionCard | null {
  const result = suggestionCardSchema.safeParse(payload);
  return result.success ? result.data : null;
}

// A card as a Prisma JSON object (primitive leaves only — assignable to
// InputJsonValue with no cast). Mirrors chat.service's mealJson.
function toPayload(card: SuggestionCard): Prisma.InputJsonObject {
  return card.meal
    ? { text: card.text, meal: { name: card.meal.name, kcal: card.meal.kcal } }
    : { text: card.text };
}
