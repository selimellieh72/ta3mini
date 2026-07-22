import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseMutationResult,
} from '@tanstack/react-query';
import type {
  BudgetResponse,
  ChatMessageResponse,
  CreateMealRequest,
  DailySuggestion,
  DaysHistoryResponse,
  HomeResponse,
  LogoutResponse,
  MagicLinkResponse,
  MealResponse,
  MeResponse,
  NotificationPrefsResponse,
  OnboardingRequest,
  UpdateNotificationPrefsRequest,
} from '@ta3mini/shared';
import { api } from './endpoints';

export const queryKeys = {
  me: ['me'] as const,
  home: ['home'] as const,
  suggestion: ['suggestion'] as const,
  thread: ['thread'] as const,
  prefs: ['prefs'] as const,
  days: ['days'] as const,
};

// --- queries ---

export function useMe() {
  return useQuery<MeResponse>({ queryKey: queryKeys.me, queryFn: api.getMe });
}

export function useHome() {
  return useQuery<HomeResponse>({ queryKey: queryKeys.home, queryFn: api.getHome });
}

// Lazy: the home composite already carries the cached card. This query is only
// fired on demand (the "get an idea" button) to generate a fresh one via the
// LLM, which is why it can surface a 503 while the rest of home keeps working.
export function useDailySuggestion() {
  return useQuery<DailySuggestion>({
    queryKey: queryKeys.suggestion,
    queryFn: api.getDailySuggestion,
    enabled: false,
  });
}

export function useThread() {
  return useQuery({ queryKey: queryKeys.thread, queryFn: api.getThread });
}

export function usePrefs() {
  return useQuery<NotificationPrefsResponse>({ queryKey: queryKeys.prefs, queryFn: api.getPrefs });
}

export function useDaysHistory() {
  return useInfiniteQuery<
    DaysHistoryResponse,
    Error,
    InfiniteData<DaysHistoryResponse>,
    typeof queryKeys.days,
    string | undefined
  >({
    queryKey: queryKeys.days,
    queryFn: ({ pageParam }) => api.getDays(pageParam),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.nextBefore ?? undefined,
  });
}

// --- mutations ---

function useInvalidateMealViews(): () => Promise<void> {
  const qc = useQueryClient();
  return async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.home }),
      qc.invalidateQueries({ queryKey: queryKeys.thread }),
      qc.invalidateQueries({ queryKey: queryKeys.days }),
      qc.invalidateQueries({ queryKey: queryKeys.me }),
    ]);
  };
}

export function useSendMessage(): UseMutationResult<ChatMessageResponse, Error, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => api.sendMessage(text),
    onSuccess: (data) => {
      // The POST response carries the fresh thread — seed the cache so the
      // history reads back consistently without a second request.
      qc.setQueryData(queryKeys.thread, { thread: data.thread });
    },
  });
}

export function useCreateMeal(): UseMutationResult<MealResponse, Error, CreateMealRequest> {
  const invalidate = useInvalidateMealViews();
  return useMutation({
    mutationFn: (body: CreateMealRequest) => api.createMeal(body),
    onSuccess: invalidate,
  });
}

export function useRelogMeal(): UseMutationResult<
  MealResponse,
  Error,
  { id: string; clientRequestId: string }
> {
  const invalidate = useInvalidateMealViews();
  return useMutation({
    mutationFn: (vars: { id: string; clientRequestId: string }) =>
      api.relogMeal(vars.id, { clientRequestId: vars.clientRequestId }),
    onSuccess: invalidate,
  });
}

export function useDeleteMeal() {
  const invalidate = useInvalidateMealViews();
  return useMutation({
    mutationFn: (id: string) => api.deleteMeal(id),
    onSuccess: invalidate,
  });
}

export function useUpdatePrefs(): UseMutationResult<
  NotificationPrefsResponse,
  Error,
  UpdateNotificationPrefsRequest
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateNotificationPrefsRequest) => api.updatePrefs(body),
    onSuccess: (data) => qc.setQueryData(queryKeys.prefs, data),
  });
}

export function useOnboard(): UseMutationResult<BudgetResponse, Error, OnboardingRequest> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: OnboardingRequest) => api.onboard(body),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.me }),
        qc.invalidateQueries({ queryKey: queryKeys.home }),
      ]);
    },
  });
}

export function useUpdateTimezone(): UseMutationResult<MeResponse, Error, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (timezone: string) => api.updateTimezone(timezone),
    onSuccess: async (data) => {
      qc.setQueryData(queryKeys.me, data);
      await qc.invalidateQueries({ queryKey: queryKeys.home });
    },
  });
}

export function useRequestMagicLink(): UseMutationResult<MagicLinkResponse, Error, string> {
  return useMutation({ mutationFn: (email: string) => api.requestMagicLink(email) });
}

export function useLogout(): UseMutationResult<LogoutResponse, Error, void> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => qc.clear(),
  });
}
