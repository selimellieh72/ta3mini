import { cn } from '../lib/cn';
import { Button } from './Button';

interface SpinnerProps {
  className?: string;
  label?: string;
}

export function Spinner({ className, label = 'Loading' }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        'inline-block h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent',
        className,
      )}
    />
  );
}

// Full-viewport splash while the session is resolving on first load.
export function Splash() {
  return (
    <div className="flex h-full min-h-screen flex-col items-center justify-center gap-3 bg-bg text-accent">
      <span className="text-4xl" aria-hidden="true">
        🥙
      </span>
      <Spinner label="Loading Ta3mini" className="text-accent" />
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Something went sideways',
  message = 'We could not load this just now.',
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-10 text-center', className)}>
      <span className="text-3xl" aria-hidden="true">
        😅
      </span>
      <div>
        <p className="font-semibold text-ink">{title}</p>
        <p className="mt-1 max-w-xs text-sm text-muted">{message}</p>
      </div>
      {onRetry !== undefined && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
