import type { HomeMeal } from '@ta3mini/shared';
import { Link, Navigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useDeleteMeal, useHome, useRelogMeal } from '../api/hooks';
import { Card } from '../components/Card';
import { CalorieRing } from '../components/CalorieRing';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/StateViews';
import { MacroBars } from '../components/MacroBars';
import { MealItem } from '../components/MealItem';
import { QuestList } from '../components/QuestList';
import { Skeleton } from '../components/Skeleton';
import { SuggestionCard } from '../components/SuggestionCard';
import { useToast } from '../lib/toast';

export function HomePage() {
  const home = useHome();
  const deleteMeal = useDeleteMeal();
  const relogMeal = useRelogMeal();
  const toast = useToast();

  if (home.isPending) {
    return <HomeSkeleton />;
  }

  if (home.isError) {
    if (home.error instanceof ApiError && home.error.isNotOnboarded) {
      return <Navigate to="/onboarding" replace />;
    }
    return (
      <ErrorState
        title="Couldn't load your day"
        message="Give it another try in a moment."
        onRetry={() => void home.refetch()}
      />
    );
  }

  const { today, macros, meals, quests, dailySuggestion, thread, user } = home.data;
  const latest = thread.length > 0 ? thread[thread.length - 1] : undefined;

  const handleDelete = (meal: HomeMeal) => {
    deleteMeal.mutate(meal.id, {
      onSuccess: () => toast.show('Meal removed'),
    });
  };

  const handleRelog = (meal: HomeMeal) => {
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
    <div className="flex flex-col gap-5">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted">{greeting()}</p>
          <h1 className="text-xl font-bold text-ink">Today</h1>
        </div>
        <span className="rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent-strong">
          ⭐ {user.xpTotal} XP
        </span>
      </header>

      <Card className="flex flex-col items-center gap-5 py-6">
        <CalorieRing
          consumed={today.consumedKcal}
          budget={today.budgetKcal}
          remaining={today.remainingKcal}
          overBy={today.overBy}
          status={today.status}
        />
        <div className="w-full">
          <MacroBars macros={macros} />
        </div>
      </Card>

      <SuggestionCard initial={dailySuggestion} />

      <section>
        <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">
          Today&rsquo;s meals
        </h2>
        <Card className="py-1">
          {meals.length === 0 ? (
            <EmptyState
              emoji="🍽️"
              title="Nothing logged yet"
              hint="Tell me what you ate in chat and I'll do the math."
            />
          ) : (
            <ul className="divide-y divide-border">
              {meals.map((meal) => (
                <li key={meal.id}>
                  <MealItem
                    meal={meal}
                    onDelete={() => handleDelete(meal)}
                    onRelog={() => handleRelog(meal)}
                    deleting={deleteMeal.isPending && deleteMeal.variables === meal.id}
                    relogging={relogMeal.isPending && relogMeal.variables?.id === meal.id}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Quests</h2>
        </div>
        <Card>
          <QuestList quests={quests} />
        </Card>
      </section>

      <Link to="/chat" className="block">
        <Card className="flex items-center gap-3 transition-colors hover:bg-surface-sunken">
          <span className="text-xl" aria-hidden="true">
            💬
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Chat</p>
            <p className="truncate text-sm text-ink">
              {latest !== undefined ? latest.content : "Say what you ate and I'll log it."}
            </p>
          </div>
          <span className="text-faint" aria-hidden="true">
            ›
          </span>
        </Card>
      </Link>
    </div>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) {
    return 'Good morning';
  }
  if (hour < 18) {
    return 'Good afternoon';
  }
  return 'Good evening';
}

function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-6 w-16" />
        </div>
        <Skeleton className="h-8 w-20 rounded-full" />
      </div>
      <Card className="flex flex-col items-center gap-5 py-6">
        <Skeleton className="h-52 w-52 rounded-full" />
        <div className="flex w-full flex-col gap-3">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-full" />
        </div>
      </Card>
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-40 w-full rounded-card" />
    </div>
  );
}
