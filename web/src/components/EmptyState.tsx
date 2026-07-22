import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

interface EmptyStateProps {
  emoji?: string;
  title: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ emoji, title, hint, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-2 px-6 py-10 text-center', className)}>
      {emoji !== undefined && (
        <span className="text-3xl" aria-hidden="true">
          {emoji}
        </span>
      )}
      <p className="font-semibold text-ink">{title}</p>
      {hint !== undefined && <p className="max-w-xs text-sm text-muted">{hint}</p>}
      {action !== undefined && <div className="mt-2">{action}</div>}
    </div>
  );
}
