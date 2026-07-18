// Pure quest-advancement rules (rules/40 — unit-tested, no I/O). One source of
// truth for what each daily quest counts, shared by the meal path (LOG_3,
// LOG_BREAKFAST) and the Phase-4 chat path (USE_CHAT). Deciding *whether* a
// quest advances lives here; persisting the advance lives in GamificationService.

export const QUEST_LOG_3 = 'LOG_3';
export const QUEST_LOG_BREAKFAST = 'LOG_BREAKFAST';
export const QUEST_USE_CHAT = 'USE_CHAT';

// A meal logged strictly before this local hour counts as breakfast (US-10).
export const BREAKFAST_BEFORE_HOUR = 12;

// The triggering event for one advancement pass, in the user's local time.
export interface QuestEventContext {
  mealLogged: boolean;
  chatUsed: boolean;
  localHour: number;
}

/**
 * How much a quest's progress advances for one triggering event. Returns 0 when
 * the event doesn't apply (e.g. a post-noon meal for LOG_BREAKFAST, or any meal
 * for USE_CHAT). Unknown quest codes never advance.
 */
export function questProgressDelta(questCode: string, ctx: QuestEventContext): number {
  switch (questCode) {
    case QUEST_LOG_3:
      return ctx.mealLogged ? 1 : 0;
    case QUEST_LOG_BREAKFAST:
      return ctx.mealLogged && ctx.localHour < BREAKFAST_BEFORE_HOUR ? 1 : 0;
    case QUEST_USE_CHAT:
      return ctx.chatUsed ? 1 : 0;
    default:
      return 0;
  }
}
