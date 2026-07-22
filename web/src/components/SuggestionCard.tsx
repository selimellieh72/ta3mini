import type { DailySuggestion } from '@ta3mini/shared';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useDailySuggestion } from '../api/hooks';
import { Card } from './Card';
import { Spinner } from './StateViews';
import { formatKcal } from '../lib/format';

interface SuggestionCardProps {
  // The DB-cached card from the home composite (null until first generated).
  initial: DailySuggestion | null;
}

export function SuggestionCard({ initial }: SuggestionCardProps) {
  const query = useDailySuggestion();
  const suggestion = query.data ?? initial;

  if (suggestion !== null && suggestion !== undefined) {
    return <FilledSuggestion suggestion={suggestion} />;
  }

  const llmDown = query.error instanceof ApiError && query.error.isLlmUnavailable;

  return (
    <Card className="border-dashed">
      {llmDown ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">
            <span aria-hidden="true">😴 </span>The kitchen brain is napping — no fresh idea right
            now.
          </p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="self-start text-sm font-semibold text-accent hover:underline"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            <span aria-hidden="true">💡 </span>Not sure what to eat?
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent-strong disabled:opacity-50"
            >
              {query.isFetching ? <Spinner className="h-4 w-4" label="Thinking" /> : '🥗'}
              Get an idea
            </button>
            <Link to="/chat" className="text-sm font-medium text-accent hover:underline">
              or ask in chat
            </Link>
          </div>
        </div>
      )}
    </Card>
  );
}

function FilledSuggestion({ suggestion }: { suggestion: DailySuggestion }) {
  return (
    <Card className="bg-accent-soft">
      <p className="text-xs font-semibold uppercase tracking-wide text-accent-strong">
        Today&rsquo;s pick
      </p>
      <p className="mt-1 text-sm text-ink">{suggestion.text}</p>
      {suggestion.meal !== undefined && (
        <div className="mt-3 flex items-center justify-between rounded-lg bg-surface px-3 py-2">
          <span className="font-medium text-ink">{suggestion.meal.name}</span>
          <span className="text-sm tabular-nums text-muted">
            {formatKcal(suggestion.meal.kcal)} kcal
          </span>
        </div>
      )}
    </Card>
  );
}
