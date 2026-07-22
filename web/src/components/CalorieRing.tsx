import { useEffect, useState } from 'react';
import type { RingStatus } from '@ta3mini/shared';
import { cn } from '../lib/cn';
import { formatKcal, statusCaption, statusStyle } from '../lib/format';

interface CalorieRingProps {
  consumed: number;
  budget: number;
  remaining: number;
  overBy: number;
  status: RingStatus;
}

const RADIUS = 84;
const STROKE = 16;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function CalorieRing({ consumed, budget, remaining, overBy, status }: CalorieRingProps) {
  const fraction = budget > 0 ? Math.min(consumed / budget, 1) : 0;
  const targetOffset = CIRCUMFERENCE * (1 - fraction);
  const [offset, setOffset] = useState(CIRCUMFERENCE);
  const style = statusStyle(status);
  const isOver = status === 'over';

  // Animate from empty → filled on mount (and whenever the target changes).
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOffset(targetOffset));
    return () => cancelAnimationFrame(frame);
  }, [targetOffset]);

  const centerValue = isOver ? formatKcal(overBy) : formatKcal(Math.max(remaining, 0));
  const centerLabel = isOver ? 'kcal over' : 'kcal left';

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-52 w-52">
        <svg
          viewBox="0 0 200 200"
          className="h-full w-full -rotate-90"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={Math.max(budget, Math.round(consumed))}
          aria-valuenow={Math.round(consumed)}
          aria-label={`${formatKcal(consumed)} of ${formatKcal(budget)} calories consumed today`}
        >
          <circle
            cx="100"
            cy="100"
            r={RADIUS}
            fill="none"
            stroke="var(--color-surface-sunken)"
            strokeWidth={STROKE}
          />
          <circle
            cx="100"
            cy="100"
            r={RADIUS}
            fill="none"
            stroke={style.ring}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)' }}
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-4xl font-bold tabular-nums text-ink">{centerValue}</span>
          <span className="text-xs font-medium uppercase tracking-wide text-muted">
            {centerLabel}
          </span>
          <span className="mt-1 text-xs text-faint">
            {formatKcal(consumed)} / {formatKcal(budget)}
          </span>
        </div>
      </div>
      <p className={cn('mt-3 max-w-xs text-center text-sm font-medium', style.text)}>
        {statusCaption(status)}
      </p>
    </div>
  );
}
