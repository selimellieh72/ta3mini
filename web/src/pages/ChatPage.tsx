import { useEffect, useRef, useState } from 'react';
import type { ChatAction, ChatActionMeal, ChatMessageResponse } from '@ta3mini/shared';
import { ApiError } from '../api/client';
import { useCreateMeal, useSendMessage, useThread } from '../api/hooks';
import { ChatBubble, TypingBubble } from '../components/ChatBubble';
import { ChatComposer } from '../components/ChatComposer';
import { EmptyState } from '../components/EmptyState';
import { ErrorState, Spinner } from '../components/StateViews';
import { MealProposalCard } from '../components/MealProposalCard';
import { Skeleton } from '../components/Skeleton';
import { useToast } from '../lib/toast';

export function ChatPage() {
  const thread = useThread();
  const sendMessage = useSendMessage();
  const createMeal = useCreateMeal();
  const toast = useToast();

  const [pending, setPending] = useState<ChatAction | null>(null);
  const [lastSent, setLastSent] = useState<string | null>(null);
  const [logged, setLogged] = useState<Set<string>>(new Set());
  const [loggingKey, setLoggingKey] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const messages = thread.data?.thread ?? [];
  const llmDown =
    sendMessage.isError &&
    sendMessage.error instanceof ApiError &&
    sendMessage.error.isLlmUnavailable;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, pending, sendMessage.isPending]);

  const applyResponse = (data: ChatMessageResponse) => {
    setPending(
      data.action.action === 'log_meal' || data.action.action === 'suggest_options'
        ? data.action
        : null,
    );
  };

  const send = (text: string) => {
    setLastSent(text);
    setPending(null);
    setLogged(new Set());
    sendMessage.mutate(text, {
      onSuccess: applyResponse,
      // On a 503 the message still persisted server-side (tx1) — pull it in.
      onError: () => void thread.refetch(),
    });
  };

  const logMeal = (key: string, meal: ChatActionMeal) => {
    setLoggingKey(key);
    createMeal.mutate(
      {
        clientRequestId: crypto.randomUUID(),
        name: meal.name,
        kcal: meal.kcal,
        proteinG: meal.protein_g,
        carbG: meal.carb_g,
        fatG: meal.fat_g,
        source: 'LLM',
      },
      {
        onSuccess: (data) => {
          setLogged((current) => new Set(current).add(key));
          if (key === 'proposal') {
            setPending(null);
          }
          toast.show(
            data.xpGranted > 0 ? `Logged ✓ · +${data.xpGranted} XP` : 'Logged ✓',
            'success',
          );
        },
        onSettled: () => setLoggingKey(null),
      },
    );
  };

  return (
    <div className="flex flex-col">
      <header className="mb-3 flex items-center gap-2">
        <h1 className="text-xl font-bold text-ink">Chat</h1>
        <span className="text-sm text-muted">your food buddy 🥙</span>
      </header>

      <div className="flex flex-col gap-3 pb-40">
        {thread.isPending ? (
          <ThreadSkeleton />
        ) : thread.isError ? (
          <ErrorState onRetry={() => void thread.refetch()} />
        ) : messages.length === 0 && !sendMessage.isPending ? (
          <EmptyState
            emoji="👋"
            title="Ahla w sahla!"
            hint="Tell me what you ate — like “shawarma and a laban ayran” — and I'll log it for you."
          />
        ) : (
          messages.map((message, index) => (
            <ChatBubble key={index} role={message.role}>
              {message.content}
            </ChatBubble>
          ))
        )}

        {/* Optimistic echo + typing indicator while the model thinks. */}
        {sendMessage.isPending && lastSent !== null && (
          <>
            <ChatBubble role="USER">{lastSent}</ChatBubble>
            <TypingBubble />
          </>
        )}

        {/* Live proposal / options — interactive cards from the fresh response. */}
        {pending !== null && pending.action === 'log_meal' && (
          <MealProposalCard
            meal={pending.meal}
            onLog={() => logMeal('proposal', pending.meal)}
            onDismiss={() => setPending(null)}
            logging={loggingKey === 'proposal'}
            logged={logged.has('proposal')}
          />
        )}
        {pending !== null && pending.action === 'suggest_options' && (
          <div className="flex flex-col gap-2">
            <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">
              Pick one to log
            </p>
            {pending.options.map((option, index) => {
              const key = `option-${index}`;
              return (
                <MealProposalCard
                  key={key}
                  meal={option}
                  onLog={() => logMeal(key, option)}
                  logging={loggingKey === key}
                  logged={logged.has(key)}
                />
              );
            })}
          </div>
        )}

        {llmDown && (
          <div className="animate-rise rounded-card border border-over-soft bg-over-soft p-4">
            <p className="text-sm text-ink">
              <span aria-hidden="true">😴 </span>The kitchen brain is napping. Your message is saved
              — try again in a moment.
            </p>
            <button
              type="button"
              onClick={() => lastSent !== null && send(lastSent)}
              disabled={sendMessage.isPending || lastSent === null}
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-over disabled:opacity-50"
            >
              {sendMessage.isPending && <Spinner className="h-4 w-4" label="Retrying" />}
              Retry
            </button>
          </div>
        )}

        <div ref={endRef} />
      </div>

      <div className="fixed inset-x-0 bottom-[72px] z-30">
        <div className="mx-auto max-w-md px-2">
          <div className="overflow-hidden rounded-2xl shadow-lift">
            <ChatComposer onSend={send} disabled={sendMessage.isPending} />
          </div>
        </div>
      </div>
    </div>
  );
}

function ThreadSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <Skeleton className="h-10 w-40 rounded-2xl" />
      </div>
      <div className="flex justify-start">
        <Skeleton className="h-16 w-56 rounded-2xl" />
      </div>
      <div className="flex justify-end">
        <Skeleton className="h-10 w-32 rounded-2xl" />
      </div>
    </div>
  );
}
