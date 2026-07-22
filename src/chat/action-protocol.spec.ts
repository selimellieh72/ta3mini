import { parseChatAction } from './action-protocol';

// Pure unit tier (rules/40, §9): the zod protocol against valid + malformed
// payloads. Model output is untrusted — every shape/bound is enforced here.
describe('parseChatAction', () => {
  const meal = { name: 'Shawarma sandwich', kcal: 610, protein_g: 28, carb_g: 52, fat_g: 30 };

  it('rejects non-JSON strings', () => {
    expect(parseChatAction('not json at all')).toEqual({ ok: false });
    expect(parseChatAction('')).toEqual({ ok: false });
  });

  it('rejects JSON that is not an object with a known action', () => {
    expect(parseChatAction('[]')).toEqual({ ok: false });
    expect(parseChatAction('42')).toEqual({ ok: false });
    expect(parseChatAction(JSON.stringify({ action: 'noodle' }))).toEqual({ ok: false });
  });

  describe('log_meal', () => {
    it('accepts a well-formed payload', () => {
      const result = parseChatAction(
        JSON.stringify({ action: 'log_meal', assistant_text: 'ok', meal }),
      );
      expect(result.ok).toBe(true);
      if (result.ok && result.action.action === 'log_meal') {
        expect(result.action.meal.kcal).toBe(610);
      }
    });

    it('rejects kcal below 1, above 5000, or non-integer', () => {
      for (const kcal of [0, 5001, 610.5]) {
        expect(
          parseChatAction(
            JSON.stringify({ action: 'log_meal', assistant_text: 'x', meal: { ...meal, kcal } }),
          ),
        ).toEqual({ ok: false });
      }
    });

    it('rejects negative macros', () => {
      expect(
        parseChatAction(
          JSON.stringify({
            action: 'log_meal',
            assistant_text: 'x',
            meal: { ...meal, protein_g: -1 },
          }),
        ),
      ).toEqual({ ok: false });
    });

    it('rejects a missing meal', () => {
      expect(parseChatAction(JSON.stringify({ action: 'log_meal', assistant_text: 'x' }))).toEqual({
        ok: false,
      });
    });
  });

  describe('clarify', () => {
    it('accepts a payload carrying question + fallback_meal', () => {
      const result = parseChatAction(
        JSON.stringify({
          action: 'clarify',
          assistant_text: 'q',
          question: 'Fried or baked?',
          fallback_meal: meal,
        }),
      );
      expect(result.ok).toBe(true);
    });

    it('rejects a clarify WITHOUT fallback_meal (required, D15)', () => {
      expect(
        parseChatAction(
          JSON.stringify({ action: 'clarify', assistant_text: 'q', question: 'Fried or baked?' }),
        ),
      ).toEqual({ ok: false });
    });

    it('rejects a clarify without a question', () => {
      expect(
        parseChatAction(
          JSON.stringify({ action: 'clarify', assistant_text: 'q', fallback_meal: meal }),
        ),
      ).toEqual({ ok: false });
    });
  });

  describe('suggest_options', () => {
    it('accepts 1..3 options', () => {
      for (const count of [1, 2, 3]) {
        const options = Array.from({ length: count }, () => meal);
        expect(
          parseChatAction(
            JSON.stringify({ action: 'suggest_options', assistant_text: 's', options }),
          ).ok,
        ).toBe(true);
      }
    });

    it('rejects 0 options and >3 options (US-07 cap)', () => {
      expect(
        parseChatAction(
          JSON.stringify({ action: 'suggest_options', assistant_text: 's', options: [] }),
        ),
      ).toEqual({ ok: false });
      expect(
        parseChatAction(
          JSON.stringify({
            action: 'suggest_options',
            assistant_text: 's',
            options: [meal, meal, meal, meal],
          }),
        ),
      ).toEqual({ ok: false });
    });
  });

  describe('off_topic', () => {
    it('accepts assistant_text only', () => {
      expect(
        parseChatAction(JSON.stringify({ action: 'off_topic', assistant_text: 'food only 🙂' })).ok,
      ).toBe(true);
    });
  });
});
