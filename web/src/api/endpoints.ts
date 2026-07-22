import {
  BudgetResponseSchema,
  ChatMessageResponseSchema,
  ChatThreadResponseSchema,
  DailySuggestionSchema,
  DaysHistoryResponseSchema,
  DeleteMealResponseSchema,
  HomeResponseSchema,
  LogoutResponseSchema,
  MagicLinkResponseSchema,
  MealResponseSchema,
  MeResponseSchema,
  NotificationPrefsResponseSchema,
  ProfileResponseSchema,
  type BudgetResponse,
  type ChatMessageResponse,
  type ChatThreadResponse,
  type CreateMealRequest,
  type DailySuggestion,
  type DaysHistoryResponse,
  type DeleteMealResponse,
  type HomeResponse,
  type LogoutResponse,
  type MagicLinkResponse,
  type MealResponse,
  type MeResponse,
  type NotificationPrefsResponse,
  type OnboardingRequest,
  type ProfileResponse,
  type RelogMealRequest,
  type UpdateNotificationPrefsRequest,
  type UpdateProfileRequest,
} from '@ta3mini/shared';
import { apiRequest } from './client';

// One thin function per route. Every function parses through the matching schema
// inside apiRequest — nothing here casts a server payload.

export const api = {
  // --- auth / identity ---
  getMe: (): Promise<MeResponse> => apiRequest('/me', MeResponseSchema),

  updateTimezone: (timezone: string): Promise<MeResponse> =>
    apiRequest('/me', MeResponseSchema, { method: 'PATCH', body: { timezone } }),

  requestMagicLink: (email: string): Promise<MagicLinkResponse> =>
    apiRequest('/auth/magic-link', MagicLinkResponseSchema, { method: 'POST', body: { email } }),

  logout: (): Promise<LogoutResponse> =>
    apiRequest('/auth/logout', LogoutResponseSchema, { method: 'POST' }),

  // --- onboarding / profile ---
  onboard: (body: OnboardingRequest): Promise<BudgetResponse> =>
    apiRequest('/onboarding', BudgetResponseSchema, { method: 'POST', body }),

  getProfile: (): Promise<ProfileResponse> => apiRequest('/profile', ProfileResponseSchema),

  updateProfile: (body: UpdateProfileRequest): Promise<BudgetResponse> =>
    apiRequest('/profile', BudgetResponseSchema, { method: 'PATCH', body }),

  // --- home / days / suggestions ---
  getHome: (): Promise<HomeResponse> => apiRequest('/home', HomeResponseSchema),

  getDays: (before?: string): Promise<DaysHistoryResponse> => {
    const query = before === undefined ? '' : `?before=${encodeURIComponent(before)}`;
    return apiRequest(`/days${query}`, DaysHistoryResponseSchema);
  },

  getDailySuggestion: (): Promise<DailySuggestion> =>
    apiRequest('/suggestions/daily', DailySuggestionSchema),

  // --- chat ---
  getThread: (): Promise<ChatThreadResponse> =>
    apiRequest('/chat/thread', ChatThreadResponseSchema),

  sendMessage: (text: string): Promise<ChatMessageResponse> =>
    apiRequest('/chat/messages', ChatMessageResponseSchema, { method: 'POST', body: { text } }),

  // --- meals ---
  createMeal: (body: CreateMealRequest): Promise<MealResponse> =>
    apiRequest('/meals', MealResponseSchema, { method: 'POST', body }),

  relogMeal: (id: string, body: RelogMealRequest): Promise<MealResponse> =>
    apiRequest(`/meals/${id}/relog`, MealResponseSchema, { method: 'POST', body }),

  deleteMeal: (id: string): Promise<DeleteMealResponse> =>
    apiRequest(`/meals/${id}`, DeleteMealResponseSchema, { method: 'DELETE' }),

  // --- notifications ---
  getPrefs: (): Promise<NotificationPrefsResponse> =>
    apiRequest('/notifications/prefs', NotificationPrefsResponseSchema),

  updatePrefs: (body: UpdateNotificationPrefsRequest): Promise<NotificationPrefsResponse> =>
    apiRequest('/notifications/prefs', NotificationPrefsResponseSchema, { method: 'PATCH', body }),
};
