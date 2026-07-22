import { Inject, Injectable } from '@nestjs/common';
import { ChatActionType, ChatMessage, ChatRole, Prisma } from '@prisma/client';
import { localDate as toLocalDate } from '../common/utils/local-day';
import { computeRing, sumConsumed } from '../common/utils/ring';
import { DaysService } from '../days/days.service';
import { GamificationService } from '../gamification/gamification.service';
import { LLM_CLIENT, LlmClient, LlmMessage, LlmUnavailableError } from '../llm/llm.types';
import { MealsService } from '../meals/meals.service';
import { SeedFoodsService } from '../meals/seed-foods.service';
import { TxClient, UnitOfWork } from '../prisma/unit-of-work';
import { ChatAction, ChatMeal, LogMealAction, parseChatAction } from './action-protocol';
import { ChatRepository } from './chat.repository';
import { SYSTEM_PROMPT_V1 } from './system-prompt';

const CONTEXT_LIMIT = 10;
const REPAIR_INSTRUCTION =
  'Your previous reply was not valid JSON matching the schema. Reply again with ONLY valid JSON.';

// A ChatMessage projected for the API (GET /chat/thread + the POST response).
export interface ChatThreadMessageView {
  role: ChatRole;
  content: string;
  actionType: ChatActionType | null;
  actionData: Prisma.JsonValue;
  createdAt: Date;
}

// POST /chat/messages result: the resolved action (proposal, not yet persisted
// as a Meal) plus today's thread (last ≤10).
export interface ChatMessageResult {
  action: ChatAction;
  thread: ChatThreadMessageView[];
}

// An action after clarify-once conversion + seed override: the object returned to
// the client, plus how it persists on the assistant message.
interface ResolvedAction {
  action: ChatAction;
  actionType: ChatActionType;
  actionData: Prisma.InputJsonValue | undefined;
}

// Chat orchestration (rules/00, rules/30): thread, LLM context, protocol parse
// with one repair retry, clarify-once, seed precedence. Holds no raw Prisma
// calls. Runs as TWO transactions around the LLM call (D16) — see handleMessage.
@Injectable()
export class ChatService {
  constructor(
    private readonly repo: ChatRepository,
    private readonly days: DaysService,
    private readonly meals: MealsService,
    private readonly seedFoods: SeedFoodsService,
    private readonly gamification: GamificationService,
    private readonly uow: UnitOfWork,
    @Inject(LLM_CLIENT) private readonly llm: LlmClient,
  ) {}

  /**
   * Handle one chat turn (§6, D14/D15/D16). TWO-TRANSACTION structure, chosen so
   * a SENT message survives an LLM failure (US-13 AC3):
   *   tx1 — ensureDay, get/create today's thread, acquire the per-thread advisory
   *         lock, persist the USER message, snapshot the context. Committing here
   *         guarantees the user message persists even if the LLM then 503s.
   *   (LLM call runs OUTSIDE any transaction — advisory xact locks release at
   *    tx1's commit, so the ≤5s completion never holds a DB lock.)
   *   tx2 — re-acquire the lock and RE-VERIFY clarify-once (the read of the last
   *         assistant action + the assistant write are one locked critical
   *         section, so two racing turns still can't both slip past D15), apply
   *         seed precedence, persist the ASSISTANT message.
   * Chat-activity XP runs afterwards in its own transaction (GamificationService
   * owns it) — kept out of tx2 to avoid nesting interactive transactions.
   */
  async handleMessage(userId: string, text: string): Promise<ChatMessageResult> {
    const prepared = await this.uow.run(async (tx) => {
      const { day } = await this.days.ensureDayForUser(userId, tx);
      const thread = await this.repo.getOrCreateThread(userId, day.localDate, tx);
      await this.repo.acquireThreadLock(tx, thread.id);
      await this.repo.appendMessage(thread.id, ChatRole.USER, text, null, undefined, tx);
      const recent = await this.repo.lastMessages(thread.id, CONTEXT_LIMIT, tx);
      return {
        threadId: thread.id,
        localDate: day.localDate,
        budgetKcal: day.budgetKcal,
        recent,
      };
    });

    const remainingKcal = await this.remainingBudget(
      userId,
      prepared.localDate,
      prepared.budgetKcal,
    );
    const context = buildContext(prepared.recent, remainingKcal);

    // LLM call (no lock held) → parse with one repair retry → else 503 (D14). A
    // transport failure from complete() propagates as LlmUnavailableError too.
    const action = await this.completeAndParse(context);

    const finalAction = await this.uow.run(async (tx) => {
      await this.repo.acquireThreadLock(tx, prepared.threadId);
      const resolved = await this.resolveAction(action, prepared.threadId, tx);
      await this.repo.appendMessage(
        prepared.threadId,
        ChatRole.ASSISTANT,
        resolved.action.assistant_text,
        resolved.actionType,
        resolved.actionData,
        tx,
      );
      return resolved.action;
    });

    await this.gamification.registerChatActivity(userId, prepared.localDate);

    const thread = await this.threadView(prepared.threadId);
    return { action: finalAction, thread };
  }

  /** Today's thread (last ≤10) for GET /chat/thread and the home composite. */
  async getTodayThread(userId: string): Promise<ChatThreadMessageView[]> {
    const timezone = await this.repo.getUserTimezone(userId);
    if (timezone === null) {
      return [];
    }
    const date = toLocalDate(timezone, new Date());
    const thread = await this.repo.findThread(userId, date);
    if (thread === null) {
      return [];
    }
    return this.threadView(thread.id);
  }

  // Parse the completion; on invalid JSON/schema, append the repair instruction
  // and try ONCE more; still invalid → 503 (D14). clarify is never an error
  // disguise. A reachable model that can't speak the protocol is unavailable.
  private async completeAndParse(context: LlmMessage[]): Promise<ChatAction> {
    const first = parseChatAction(await this.llm.complete(context));
    if (first.ok) {
      return first.action;
    }
    const repaired: LlmMessage[] = [...context, { role: 'system', content: REPAIR_INSTRUCTION }];
    const second = parseChatAction(await this.llm.complete(repaired));
    if (second.ok) {
      return second.action;
    }
    throw new LlmUnavailableError();
  }

  // Clarify-once (D15) + seed precedence (D10, rules/30 #3). Runs inside tx2 under
  // the re-acquired lock so the clarify-once read/write is atomic per thread.
  private async resolveAction(
    action: ChatAction,
    threadId: string,
    tx: TxClient,
  ): Promise<ResolvedAction> {
    if (action.action === 'clarify') {
      const previous = await this.repo.lastAssistantAction(threadId, tx);
      if (previous === ChatActionType.CLARIFY) {
        const converted: LogMealAction = {
          action: 'log_meal',
          assistant_text: action.assistant_text,
          meal: action.fallback_meal,
        };
        return this.resolveLogMeal(converted);
      }
      return {
        action,
        actionType: ChatActionType.CLARIFY,
        actionData: {
          question: action.question,
          fallback_meal: mealJson(action.fallback_meal),
        },
      };
    }
    if (action.action === 'log_meal') {
      return this.resolveLogMeal(action);
    }
    if (action.action === 'suggest_options') {
      return {
        action,
        actionType: ChatActionType.SUGGEST_OPTIONS,
        actionData: { options: action.options.map(mealJson) },
      };
    }
    return { action, actionType: ChatActionType.OFF_TOPIC, actionData: undefined };
  }

  // Seed precedence (US-05): a name match overrides the model's macros with seed
  // values and records seedMatched/seedFoodId in actionData. MealsService
  // re-matches at save time regardless (D10), so this is the proposal-time view.
  private async resolveLogMeal(action: LogMealAction): Promise<ResolvedAction> {
    const seed = await this.seedFoods.match(action.meal.name);
    if (seed) {
      const meal: ChatMeal = {
        name: action.meal.name,
        kcal: seed.kcal,
        protein_g: seed.proteinG,
        carb_g: seed.carbG,
        fat_g: seed.fatG,
      };
      return {
        action: { action: 'log_meal', assistant_text: action.assistant_text, meal },
        actionType: ChatActionType.LOG_MEAL,
        actionData: { meal: mealJson(meal), seedMatched: true, seedFoodId: seed.id },
      };
    }
    return {
      action,
      actionType: ChatActionType.LOG_MEAL,
      actionData: { meal: mealJson(action.meal), seedMatched: false },
    };
  }

  // The remaining-kcal line for the prompt: today's frozen budget minus consumed.
  private async remainingBudget(
    userId: string,
    localDate: string,
    budgetKcal: number,
  ): Promise<number> {
    const meals = await this.meals.listForDay(userId, localDate);
    const consumed = sumConsumed(meals).kcal;
    return computeRing(budgetKcal, consumed).remainingKcal;
  }

  private async threadView(threadId: string): Promise<ChatThreadMessageView[]> {
    const messages = await this.repo.lastMessages(threadId, CONTEXT_LIMIT);
    return messages.map(toThreadMessageView);
  }
}

function buildContext(recent: ChatMessage[], remainingKcal: number): LlmMessage[] {
  // recent already ends with the just-persisted user message — never re-appended.
  return [
    { role: 'system', content: SYSTEM_PROMPT_V1 },
    ...recent.map(toLlmMessage),
    { role: 'system', content: `User's remaining budget today: ${remainingKcal} kcal` },
  ];
}

function toLlmMessage(message: ChatMessage): LlmMessage {
  return {
    role: message.role === ChatRole.USER ? 'user' : 'assistant',
    content: message.content,
  };
}

function toThreadMessageView(message: ChatMessage): ChatThreadMessageView {
  return {
    role: message.role,
    content: message.content,
    actionType: message.actionType,
    actionData: message.actionData,
    createdAt: message.createdAt,
  };
}

// A meal payload as a Prisma JSON object (primitive leaves only — assignable to
// InputJsonValue with no cast).
function mealJson(meal: ChatMeal): Prisma.InputJsonObject {
  return {
    name: meal.name,
    kcal: meal.kcal,
    protein_g: meal.protein_g,
    carb_g: meal.carb_g,
    fat_g: meal.fat_g,
  };
}
