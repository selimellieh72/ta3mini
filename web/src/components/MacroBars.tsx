import type { HomeMacros, Macro } from '@ta3mini/shared';
import { formatGrams } from '../lib/format';

interface MacroBarsProps {
  macros: HomeMacros;
}

interface MacroRow {
  key: string;
  label: string;
  color: string;
  macro: Macro;
}

export function MacroBars({ macros }: MacroBarsProps) {
  const rows: MacroRow[] = [
    { key: 'protein', label: 'Protein', color: 'var(--color-accent)', macro: macros.protein },
    { key: 'carb', label: 'Carbs', color: 'var(--color-warn)', macro: macros.carb },
    { key: 'fat', label: 'Fat', color: 'var(--color-over)', macro: macros.fat },
  ];

  return (
    <div className="flex flex-col gap-3">
      {rows.map((row) => (
        <MacroMeter key={row.key} row={row} />
      ))}
    </div>
  );
}

function MacroMeter({ row }: { row: MacroRow }) {
  const { consumed, target } = row.macro;
  const percent = target > 0 ? Math.min((consumed / target) * 100, 100) : 0;

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-medium text-ink">{row.label}</span>
        <span className="tabular-nums text-muted">
          {formatGrams(consumed)}
          <span className="text-faint"> / {formatGrams(target)}</span>
        </span>
      </div>
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-surface-sunken"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={Math.round(target)}
        aria-valuenow={Math.round(consumed)}
        aria-label={`${row.label}: ${formatGrams(consumed)} of ${formatGrams(target)}`}
      >
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${percent}%`, backgroundColor: row.color }}
        />
      </div>
    </div>
  );
}
