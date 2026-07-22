import type { HomeMeal, MealSource } from '@ta3mini/shared';
import { formatKcal, formatTime } from '../lib/format';
import { Spinner } from './StateViews';

interface MealItemProps {
  meal: HomeMeal;
  onDelete: () => void;
  onRelog: () => void;
  deleting: boolean;
  relogging: boolean;
}

const SOURCE_BADGE: Record<MealSource, { label: string; className: string }> = {
  SEED: { label: 'Seed', className: 'bg-accent-soft text-accent-strong' },
  LLM: { label: 'AI', className: 'bg-warn-soft text-warn' },
  RELOG: { label: 'Again', className: 'bg-good-soft text-good' },
  MANUAL: { label: 'Manual', className: 'bg-surface-sunken text-muted' },
};

export function MealItem({ meal, onDelete, onRelog, deleting, relogging }: MealItemProps) {
  const badge = SOURCE_BADGE[meal.source];

  return (
    <div className="flex items-center gap-3 py-3">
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
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onRelog}
          disabled={relogging}
          aria-label={`Log ${meal.name} again`}
          className="rounded-full px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent-soft disabled:opacity-50"
        >
          {relogging ? <Spinner className="h-4 w-4" label="Logging again" /> : 'Log again'}
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={deleting}
          aria-label={`Delete ${meal.name}`}
          className="rounded-full p-2 text-faint transition-colors hover:bg-over-soft hover:text-over disabled:opacity-50"
        >
          {deleting ? (
            <Spinner className="h-4 w-4" label="Deleting" />
          ) : (
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
              <path
                d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-8 0v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
