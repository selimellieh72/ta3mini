import { useState } from 'react';
import type { DayHistoryItem, DayMeal, MealSource } from '@ta3mini/shared';
import { useDaysHistory, useRelogMeal } from '../api/hooks';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { ErrorState, Spinner } from '../components/StateViews';
import { Skeleton } from '../components/Skeleton';
import { cn } from '../lib/cn';
import { formatDayLabel, formatKcal, formatTime } from '../lib/format';
import { useToast } from '../lib/toast';

const SOURCE_BADGE: Record<MealSource, { label: string; className: string }> = {
  SEED: { label: 'Seed', className: 'bg-accent-soft text-accent-strong' },
  LLM: { label: 'AI', className: 'bg-warn-soft text-warn' },
  RELOG: { label: 'Again', className: 'bg-good-soft text-good' },
  MANUAL: { label: 'Manual', className: 'bg-surface-sunken text-muted' },
};

export function HistoryPage() {
  const history = useDaysHistory();
  const relogMeal = useRelogMeal();
  const toast = useToast();
  const [expanded, setExpanded] = useState<string | null>(null);

  const days = history.data?.pages.flatMap((page) => page.days) ?? [];
  const reloggingId = relogMeal.isPending ? relogMeal.variables?.id : undefined;

  const handleRelog = (meal: DayMeal) => {
    relogMeal.mutate(
      { id: meal.id, clientRequestId: crypto.randomUUID() },
      {
        onSuccess: (data) =>
          toast.show(
            data.xpGranted > 0 ? `Logged again · +${data.xpGranted} XP` : 'Logged again',
            'success',
          ),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-ink">History</h1>

      {history.isPending ? (
        <HistorySkeleton />
      ) : history.isError ? (
        <ErrorState onRetry={() => void history.refetch()} />
      ) : days.length === 0 ? (
        <EmptyState
          emoji="📅"
          title="No days yet"
          hint="Once you start logging, your daily recaps will land here."
        />
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {days.map((day) => (
              <li key={day.localDate}>
                <DayRow
                  day={day}
                  expanded={expanded === day.localDate}
                  onToggle={() =>
                    setExpanded((current) => (current === day.localDate ? null : day.localDate))
                  }
                  onRelog={handleRelog}
                  reloggingId={reloggingId}
                />
              </li>
            ))}
          </ul>

          {history.hasNextPage && (
            <button
              type="button"
              onClick={() => void history.fetchNextPage()}
              disabled={history.isFetchingNextPage}
              className="mx-auto inline-flex items-center gap-2 rounded-full bg-surface px-5 py-2 text-sm font-semibold text-accent shadow-soft disabled:opacity-50"
            >
              {history.isFetchingNextPage && <Spinner className="h-4 w-4" label="Loading" />}
              Load more
            </button>
          )}
        </>
      )}
    </div>
  );
}

interface DayRowProps {
  day: DayHistoryItem;
  expanded: boolean;
  onToggle: () => void;
  onRelog: (meal: DayMeal) => void;
  reloggingId: string | undefined;
}

function DayRow({ day, expanded, onToggle, onRelog, reloggingId }: DayRowProps) {
  const isOver = day.consumedKcal > day.budgetKcal;
  const percent = day.budgetKcal > 0 ? Math.min((day.consumedKcal / day.budgetKcal) * 100, 100) : 0;
  const hasMeals = day.meals.length > 0;

  return (
    <Card className="overflow-hidden p-0">
      <button
        type="button"
        onClick={hasMeals ? onToggle : undefined}
        disabled={!hasMeals}
        aria-expanded={hasMeals ? expanded : undefined}
        className={cn(
          'flex w-full items-center gap-4 px-4 py-3 text-left',
          hasMeals && 'transition-colors hover:bg-surface-sunken',
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium text-ink">{formatDayLabel(day.localDate)}</p>
            <p className="text-sm tabular-nums text-muted">
              {formatKcal(day.consumedKcal)}
              <span className="text-faint"> / {formatKcal(day.budgetKcal)}</span>
            </p>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-sunken">
            <div
              className={cn('h-full rounded-full', isOver ? 'bg-warn' : 'bg-accent')}
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {day.mealCount} {day.mealCount === 1 ? 'meal' : 'meals'}
            {isOver && <span className="text-warn"> · a bit over</span>}
          </p>
        </div>
        {hasMeals && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            aria-hidden="true"
            className={cn('shrink-0 text-faint transition-transform', expanded && 'rotate-180')}
          >
            <path
              d="M6 9l6 6 6-6"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>

      {hasMeals && expanded && (
        <ul className="divide-y divide-border border-t border-border">
          {day.meals.map((meal) => (
            <li key={meal.id}>
              <HistoryMealRow
                meal={meal}
                onRelog={() => onRelog(meal)}
                relogging={reloggingId === meal.id}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

interface HistoryMealRowProps {
  meal: DayMeal;
  onRelog: () => void;
  relogging: boolean;
}

function HistoryMealRow({ meal, onRelog, relogging }: HistoryMealRowProps) {
  const badge = SOURCE_BADGE[meal.source];

  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate font-medium text-ink">{meal.name}</p>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}>
            {badge.label}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-muted">
          <span className="tabular-nums">{formatKcal(meal.kcal)}</span> kcal · P
          {Math.round(meal.proteinG)} · C{Math.round(meal.carbG)} · F{Math.round(meal.fatG)}
          {formatTime(meal.loggedAt) !== '' && <span> · {formatTime(meal.loggedAt)}</span>}
        </p>
      </div>
      <button
        type="button"
        onClick={onRelog}
        disabled={relogging}
        aria-label={`Log ${meal.name} again`}
        className="shrink-0 rounded-full px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent-soft disabled:opacity-50"
      >
        {relogging ? <Spinner className="h-4 w-4" label="Logging again" /> : 'Log again'}
      </button>
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div className="flex flex-col gap-2">
      {[0, 1, 2, 3, 4].map((index) => (
        <Skeleton key={index} className="h-20 w-full rounded-card" />
      ))}
    </div>
  );
}
