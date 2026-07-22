import { z } from 'zod';
import {
  BudgetResponseSchema,
  ChatActionSchema,
  ChatMessageRequestSchema,
  ChatMessageResponseSchema,
  ChatThreadMessageSchema,
  ChatThreadResponseSchema,
  CreateMealRequestSchema,
  DailySuggestionSchema,
  DaysHistoryResponseSchema,
  DaysQuerySchema,
  DeleteMealResponseSchema,
  HomeResponseSchema,
  LinkInvalidErrorSchema,
  LlmUnavailableErrorSchema,
  LogoutResponseSchema,
  MagicLinkResponseSchema,
  MealResponseSchema,
  MeResponseSchema,
  NotificationPrefsResponseSchema,
  OnboardingRequestSchema,
  ProfileResponseSchema,
  RelogMealRequestSchema,
  UpdateNotificationPrefsRequestSchema,
  UpdateProfileRequestSchema,
  jsonValueSchema,
} from '@ta3mini/shared';

// Backend DTO / wire types — TYPE-ONLY imports (erased at runtime, no DB, no Nest).
import type { MeResponseDto } from '../../src/users/dto/me-response.dto';
import type {
  BudgetResponseDto,
  OnboardingDto,
  ProfileResponseDto,
  UpdateProfileDto,
} from '../../src/profile/dto/onboarding.dto';
import type { LogoutResponseDto, MagicLinkResponseDto } from '../../src/auth/dto/auth-response.dto';
import type { HomeResponseDto } from '../../src/home/dto/home-response.dto';
import type { ChatMessageDto } from '../../src/chat/dto/chat-message.dto';
import type { ChatAction } from '../../src/chat/action-protocol';
import type { ChatMessageResult, ChatThreadMessageView } from '../../src/chat/chat.service';
import type {
  CreateMealDto,
  DeleteMealResponseDto,
  MealResponseDto,
  RelogMealDto,
} from '../../src/meals/dto/create-meal.dto';
import type { QueryDaysDto } from '../../src/days/dto/query-days.dto';
import type { DaysHistoryResponseDto } from '../../src/days/dto/days-history-response.dto';
import type { DailySuggestionDto } from '../../src/suggestions/dto/suggestion-response.dto';
import type {
  NotificationPrefsResponseDto,
  UpdateNotificationPrefsDto,
} from '../../src/notifications/dto/notification-prefs.dto';

// The actual error bodies — imported for runtime, DB-free (only @nestjs/common).
import { LlmUnavailableError } from '../../src/llm/llm.types';
import { MagicLinkInvalidException } from '../../src/auth/magic-link-invalid.exception';

// ---------------------------------------------------------------------------
// STATIC CONFORMANCE — tsc IS the assertion. Each pair binds the shared schema's
// inferred type to the backend DTO / wire type in BOTH directions; a drift on
// either side fails `npm run typecheck`. Unused by design (prefixed `_`).
// ---------------------------------------------------------------------------

// auth — GET/PATCH /me
const _meFromShared: MeResponseDto = {} as z.infer<typeof MeResponseSchema>;
const _meToShared: z.infer<typeof MeResponseSchema> = {} as MeResponseDto;

// auth — POST /auth/magic-link + POST /auth/logout response bodies
const _magicLinkFromShared: MagicLinkResponseDto = {} as z.infer<typeof MagicLinkResponseSchema>;
const _magicLinkToShared: z.infer<typeof MagicLinkResponseSchema> = {} as MagicLinkResponseDto;
const _logoutFromShared: LogoutResponseDto = {} as z.infer<typeof LogoutResponseSchema>;
const _logoutToShared: z.infer<typeof LogoutResponseSchema> = {} as LogoutResponseDto;

// profile — POST /onboarding + PATCH /profile requests, budget + profile responses
const _onboardFromShared: OnboardingDto = {} as z.infer<typeof OnboardingRequestSchema>;
const _onboardToShared: z.infer<typeof OnboardingRequestSchema> = {} as OnboardingDto;
const _updateProfileFromShared: UpdateProfileDto = {} as z.infer<typeof UpdateProfileRequestSchema>;
const _updateProfileToShared: z.infer<typeof UpdateProfileRequestSchema> = {} as UpdateProfileDto;
const _budgetFromShared: BudgetResponseDto = {} as z.infer<typeof BudgetResponseSchema>;
const _budgetToShared: z.infer<typeof BudgetResponseSchema> = {} as BudgetResponseDto;
const _profileFromShared: ProfileResponseDto = {} as z.infer<typeof ProfileResponseSchema>;
const _profileToShared: z.infer<typeof ProfileResponseSchema> = {} as ProfileResponseDto;

// home — GET /home (all Dates already ISO strings in the DTO)
const _homeFromShared: HomeResponseDto = {} as z.infer<typeof HomeResponseSchema>;
const _homeToShared: z.infer<typeof HomeResponseSchema> = {} as HomeResponseDto;

// chat — request
const _chatReqFromShared: ChatMessageDto = {} as z.infer<typeof ChatMessageRequestSchema>;
const _chatReqToShared: z.infer<typeof ChatMessageRequestSchema> = {} as ChatMessageDto;

// chat — the action mirrors src/chat/action-protocol.ts exactly (the real payload)
const _actionFromShared: ChatAction = {} as z.infer<typeof ChatActionSchema>;
const _actionToShared: z.infer<typeof ChatActionSchema> = {} as ChatAction;

// chat — a persisted thread message. WIRE shape: Date -> ISO string, Prisma.JsonValue
// -> plain JSON (see shared/README). Derived from the real service view type so a
// drift in role/content/actionType still trips the check.
type ChatThreadMessageWire = Omit<ChatThreadMessageView, 'createdAt' | 'actionData'> & {
  createdAt: string;
  actionData: z.infer<typeof jsonValueSchema>;
};
const _threadMsgFromShared: ChatThreadMessageWire = {} as z.infer<typeof ChatThreadMessageSchema>;
const _threadMsgToShared: z.infer<typeof ChatThreadMessageSchema> = {} as ChatThreadMessageWire;

// chat — POST /chat/messages response + GET /chat/thread response (wire shapes)
type ChatMessageResponseWire = {
  action: ChatMessageResult['action'];
  thread: ChatThreadMessageWire[];
};
const _chatRespFromShared: ChatMessageResponseWire = {} as z.infer<
  typeof ChatMessageResponseSchema
>;
const _chatRespToShared: z.infer<typeof ChatMessageResponseSchema> = {} as ChatMessageResponseWire;
const _threadRespFromShared: { thread: ChatThreadMessageWire[] } = {} as z.infer<
  typeof ChatThreadResponseSchema
>;
const _threadRespToShared: z.infer<typeof ChatThreadResponseSchema> = {} as {
  thread: ChatThreadMessageWire[];
};

// meals — requests + responses
const _createFromShared: CreateMealDto = {} as z.infer<typeof CreateMealRequestSchema>;
const _createToShared: z.infer<typeof CreateMealRequestSchema> = {} as CreateMealDto;
const _relogFromShared: RelogMealDto = {} as z.infer<typeof RelogMealRequestSchema>;
const _relogToShared: z.infer<typeof RelogMealRequestSchema> = {} as RelogMealDto;
const _mealRespFromShared: MealResponseDto = {} as z.infer<typeof MealResponseSchema>;
const _mealRespToShared: z.infer<typeof MealResponseSchema> = {} as MealResponseDto;
const _delFromShared: DeleteMealResponseDto = {} as z.infer<typeof DeleteMealResponseSchema>;
const _delToShared: z.infer<typeof DeleteMealResponseSchema> = {} as DeleteMealResponseDto;

// days — GET /days query + response
const _daysQueryFromShared: QueryDaysDto = {} as z.infer<typeof DaysQuerySchema>;
const _daysQueryToShared: z.infer<typeof DaysQuerySchema> = {} as QueryDaysDto;
const _daysRespFromShared: DaysHistoryResponseDto = {} as z.infer<typeof DaysHistoryResponseSchema>;
const _daysRespToShared: z.infer<typeof DaysHistoryResponseSchema> = {} as DaysHistoryResponseDto;

// suggestions — GET /suggestions/daily
const _sugFromShared: DailySuggestionDto = {} as z.infer<typeof DailySuggestionSchema>;
const _sugToShared: z.infer<typeof DailySuggestionSchema> = {} as DailySuggestionDto;

// notifications — GET/PATCH /notifications/prefs
const _prefsReqFromShared: UpdateNotificationPrefsDto = {} as z.infer<
  typeof UpdateNotificationPrefsRequestSchema
>;
const _prefsReqToShared: z.infer<typeof UpdateNotificationPrefsRequestSchema> =
  {} as UpdateNotificationPrefsDto;
const _prefsRespFromShared: NotificationPrefsResponseDto = {} as z.infer<
  typeof NotificationPrefsResponseSchema
>;
const _prefsRespToShared: z.infer<typeof NotificationPrefsResponseSchema> =
  {} as NotificationPrefsResponseDto;

// ---------------------------------------------------------------------------
// RUNTIME SPOT-CHECKS — a representative payload parses; a malformed one fails.
// ---------------------------------------------------------------------------

describe('shared contract — /home runtime conformance', () => {
  const validHome: z.infer<typeof HomeResponseSchema> = {
    user: { id: 'clx123abc', email: 'user@example.com', timezone: 'Asia/Beirut', xpTotal: 1240 },
    today: {
      localDate: '2026-07-19',
      budgetKcal: 2100,
      consumedKcal: 1450,
      remainingKcal: 650,
      status: 'green',
      overBy: 0,
    },
    macros: {
      protein: { consumed: 88, target: 150 },
      carb: { consumed: 160, target: 210 },
      fat: { consumed: 45, target: 70 },
    },
    meals: [
      {
        id: 'clxmeal01',
        name: 'Shawarma sandwich',
        kcal: 610,
        proteinG: 28,
        carbG: 52,
        fatG: 30,
        source: 'SEED',
        loggedAt: '2026-07-19T12:00:00.000Z',
      },
    ],
    quests: [
      {
        code: 'LOG_3',
        title: 'Log 3 meals',
        progress: 2,
        targetCount: 3,
        completed: false,
        xpReward: 20,
      },
    ],
    dailySuggestion: {
      text: 'Three that fit your 650 kcal left:',
      meal: { name: 'Grilled chicken breast', kcal: 520 },
    },
    thread: [
      { role: 'USER', content: 'What should I eat?', createdAt: '2026-07-19T12:01:00.000Z' },
    ],
  };

  it('parses a representative valid /home payload', () => {
    expect(HomeResponseSchema.parse(validHome)).toEqual(validHome);
  });

  it('rejects a malformed /home payload (bad ring status)', () => {
    const bad = { ...validHome, today: { ...validHome.today, status: 'purple' } };
    expect(HomeResponseSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a /home payload missing a required section', () => {
    const { macros: _omitted, ...bad } = validHome;
    expect(HomeResponseSchema.safeParse(bad).success).toBe(false);
  });
});

describe('shared contract — chat action runtime conformance', () => {
  it('parses a valid log_meal action', () => {
    const action = {
      action: 'log_meal',
      assistant_text: 'Got it — logging your shawarma sandwich.',
      meal: { name: 'Shawarma sandwich', kcal: 610, protein_g: 28, carb_g: 52, fat_g: 30 },
    };
    expect(ChatActionSchema.safeParse(action).success).toBe(true);
  });

  it('rejects an unknown action discriminator', () => {
    const action = { action: 'delete_everything', assistant_text: 'nope' };
    expect(ChatActionSchema.safeParse(action).success).toBe(false);
  });
});

describe('shared contract — profile & auth runtime conformance', () => {
  it('parses a representative /onboarding request', () => {
    const body = {
      age: 28,
      sex: 'MALE',
      heightCm: 175,
      weightKg: 72,
      activity: 'MODERATE',
      goalPace: 'MILD',
    };
    expect(OnboardingRequestSchema.parse(body)).toEqual(body);
  });

  it('rejects an out-of-range onboarding age and an unknown enum value', () => {
    const base = {
      age: 28,
      sex: 'MALE',
      heightCm: 175,
      weightKg: 72,
      activity: 'MODERATE',
      goalPace: 'MILD',
    };
    expect(OnboardingRequestSchema.safeParse({ ...base, age: 8 }).success).toBe(false);
    expect(OnboardingRequestSchema.safeParse({ ...base, sex: 'OTHER' }).success).toBe(false);
  });

  it('accepts a partial /profile PATCH body', () => {
    expect(UpdateProfileRequestSchema.parse({ weightKg: 70 })).toEqual({ weightKg: 70 });
    expect(UpdateProfileRequestSchema.parse({})).toEqual({});
  });

  it('parses the budget + profile responses', () => {
    const budget = {
      budgetKcal: 2100,
      proteinTargetG: 150,
      carbTargetG: 210,
      fatTargetG: 70,
      localDate: '2026-07-19',
    };
    expect(BudgetResponseSchema.parse(budget)).toEqual(budget);
    const profile = {
      age: 28,
      sex: 'FEMALE',
      heightCm: 165,
      weightKg: 60,
      activity: 'LIGHT',
      goalPace: 'MAINTAIN',
    };
    expect(ProfileResponseSchema.parse(profile)).toEqual(profile);
  });

  it('parses the auth response bodies', () => {
    expect(MagicLinkResponseSchema.parse({ sent: true })).toEqual({ sent: true });
    expect(LogoutResponseSchema.parse({ success: true })).toEqual({ success: true });
  });
});

describe('shared contract — error bodies match the backend', () => {
  it('the LLM-down 503 body conforms to LlmUnavailableErrorSchema', () => {
    expect(LlmUnavailableErrorSchema.parse(new LlmUnavailableError().getResponse())).toEqual({
      error: 'llm_unavailable',
      retryable: true,
    });
  });

  it('the magic-link-invalid 401 body conforms to LinkInvalidErrorSchema', () => {
    expect(LinkInvalidErrorSchema.parse(new MagicLinkInvalidException().getResponse())).toEqual({
      error: 'link_invalid',
    });
  });
});
