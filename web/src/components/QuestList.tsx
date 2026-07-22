import type { HomeQuest } from '@ta3mini/shared';
import { cn } from '../lib/cn';

interface QuestListProps {
  quests: HomeQuest[];
}

export function QuestList({ quests }: QuestListProps) {
  if (quests.length === 0) {
    return <p className="text-sm text-muted">No quests today — check back tomorrow.</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {quests.map((quest) => (
        <QuestRow key={quest.code} quest={quest} />
      ))}
    </ul>
  );
}

function QuestRow({ quest }: { quest: HomeQuest }) {
  const percent =
    quest.targetCount > 0 ? Math.min((quest.progress / quest.targetCount) * 100, 100) : 0;

  return (
    <li>
      <div className="mb-1 flex items-center justify-between gap-2 text-sm">
        <span className={cn('font-medium', quest.completed ? 'text-good' : 'text-ink')}>
          {quest.completed && <span aria-hidden="true">✓ </span>}
          {quest.title}
        </span>
        <span className="shrink-0 rounded-full bg-surface-sunken px-2 py-0.5 text-xs font-semibold text-muted">
          +{quest.xpReward} XP
        </span>
      </div>
      <div className="flex items-center gap-2">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={quest.targetCount}
          aria-valuenow={Math.min(quest.progress, quest.targetCount)}
          aria-label={`${quest.title}: ${quest.progress} of ${quest.targetCount}`}
        >
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-700 ease-out',
              quest.completed ? 'bg-good' : 'bg-accent',
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="w-10 shrink-0 text-right text-xs tabular-nums text-muted">
          {Math.min(quest.progress, quest.targetCount)}/{quest.targetCount}
        </span>
      </div>
    </li>
  );
}
