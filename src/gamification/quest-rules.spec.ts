import {
  QUEST_LOG_3,
  QUEST_LOG_BREAKFAST,
  QUEST_USE_CHAT,
  questProgressDelta,
} from './quest-rules';

// Pure tier (rules/40): the quest-advancement decision, no I/O.
describe('questProgressDelta', () => {
  const meal = { mealLogged: true, chatUsed: false, localHour: 8 };
  const chat = { mealLogged: false, chatUsed: true, localHour: 8 };

  it('LOG_3 advances on any meal, not on chat', () => {
    expect(questProgressDelta(QUEST_LOG_3, meal)).toBe(1);
    expect(questProgressDelta(QUEST_LOG_3, chat)).toBe(0);
  });

  it('LOG_BREAKFAST advances only for a meal strictly before local noon', () => {
    expect(questProgressDelta(QUEST_LOG_BREAKFAST, { ...meal, localHour: 8 })).toBe(1);
    expect(questProgressDelta(QUEST_LOG_BREAKFAST, { ...meal, localHour: 11 })).toBe(1);
    expect(questProgressDelta(QUEST_LOG_BREAKFAST, { ...meal, localHour: 12 })).toBe(0);
    expect(questProgressDelta(QUEST_LOG_BREAKFAST, { ...meal, localHour: 20 })).toBe(0);
    expect(questProgressDelta(QUEST_LOG_BREAKFAST, chat)).toBe(0);
  });

  it('USE_CHAT advances on chat use, not on a meal', () => {
    expect(questProgressDelta(QUEST_USE_CHAT, chat)).toBe(1);
    expect(questProgressDelta(QUEST_USE_CHAT, meal)).toBe(0);
  });

  it('unknown quest codes never advance', () => {
    expect(questProgressDelta('MYSTERY', meal)).toBe(0);
  });
});
