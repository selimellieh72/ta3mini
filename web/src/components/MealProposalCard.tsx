import type { ChatActionMeal } from '@ta3mini/shared';
import { cn } from '../lib/cn';
import { formatKcal } from '../lib/format';
import { Spinner } from './StateViews';

interface MealProposalCardProps {
  meal: ChatActionMeal;
  onLog: () => void;
  logging: boolean;
  logged: boolean;
  onDismiss?: () => void;
}

export function MealProposalCard({
  meal,
  onLog,
  logging,
  logged,
  onDismiss,
}: MealProposalCardProps) {
  return (
    <div className="animate-rise rounded-card border border-accent-soft bg-surface p-4 shadow-soft">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-ink">{meal.name}</p>
        <span className="shrink-0 text-sm font-semibold tabular-nums text-accent-strong">
          {formatKcal(meal.kcal)} kcal
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <MacroChip label="Protein" value={meal.protein_g} />
        <MacroChip label="Carbs" value={meal.carb_g} />
        <MacroChip label="Fat" value={meal.fat_g} />
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={onLog}
          disabled={logging || logged}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold transition-colors',
            logged
              ? 'bg-good-soft text-good'
              : 'bg-accent text-on-accent hover:bg-accent-strong disabled:opacity-60',
          )}
        >
          {logging && <Spinner className="h-4 w-4" label="Logging" />}
          {logged ? 'Logged ✓' : 'Log it ✓'}
        </button>
        {onDismiss !== undefined && !logged && (
          <button
            type="button"
            onClick={onDismiss}
            disabled={logging}
            className="rounded-full px-4 py-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface-sunken"
          >
            Not now
          </button>
        )}
      </div>
    </div>
  );
}

function MacroChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-surface-sunken py-2">
      <p className="text-sm font-semibold tabular-nums text-ink">{Math.round(value)}g</p>
      <p className="text-[11px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}
