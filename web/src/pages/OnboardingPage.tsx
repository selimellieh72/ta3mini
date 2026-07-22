import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOnboard } from '../api/hooks';
import {
  OnboardingRequestSchema,
  type ActivityLevel,
  type GoalPace,
  type Sex,
} from '@ta3mini/shared';
import { ApiError } from '../api/client';
import { Button } from '../components/Button';
import { cn } from '../lib/cn';

const SEX_OPTIONS: { value: Sex; label: string }[] = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
];

const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string; hint: string }[] = [
  { value: 'SEDENTARY', label: 'Sedentary', hint: 'Little to no exercise' },
  { value: 'LIGHT', label: 'Light', hint: 'Exercise 1–2 days a week' },
  { value: 'MODERATE', label: 'Moderate', hint: 'Exercise 3–4 days a week' },
  { value: 'ACTIVE', label: 'Active', hint: 'Exercise 5–6 days a week' },
  { value: 'VERY_ACTIVE', label: 'Very active', hint: 'Hard training or a physical job' },
];

const GOAL_OPTIONS: { value: GoalPace; label: string; hint: string }[] = [
  { value: 'MAINTAIN', label: 'Maintain', hint: 'Stay right where I am' },
  { value: 'MILD', label: 'Gentle', hint: 'Ease into it, ~0.25 kg/week' },
  { value: 'MODERATE', label: 'Steady', hint: 'A clear pace, ~0.5 kg/week' },
  { value: 'AGGRESSIVE', label: 'Fast', hint: 'Push it, ~0.75 kg/week' },
];

const STEP_COUNT = 4;

export function OnboardingPage() {
  const navigate = useNavigate();
  const onboard = useOnboard();

  const [step, setStep] = useState(0);
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<Sex | null>(null);
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [activity, setActivity] = useState<ActivityLevel | null>(null);
  const [goalPace, setGoalPace] = useState<GoalPace | null>(null);

  const ageNum = Number(age);
  const heightNum = Number(heightCm);
  const weightNum = Number(weightKg);

  const stepValid: boolean[] = [
    Number.isInteger(ageNum) && ageNum >= 13 && ageNum <= 100 && sex !== null,
    heightNum >= 100 && heightNum <= 250 && weightNum >= 30 && weightNum <= 300,
    activity !== null,
    goalPace !== null,
  ];

  const canAdvance = stepValid[step] === true;

  const finish = () => {
    const parsed = OnboardingRequestSchema.safeParse({
      age: ageNum,
      sex,
      heightCm: heightNum,
      weightKg: weightNum,
      activity,
      goalPace,
    });
    if (!parsed.success) {
      return;
    }
    onboard.mutate(parsed.data, {
      onSuccess: () => navigate('/', { replace: true }),
    });
  };

  const next = () => {
    if (!canAdvance) {
      return;
    }
    if (step < STEP_COUNT - 1) {
      setStep((value) => value + 1);
    } else {
      finish();
    }
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col px-6 py-8">
      <ProgressDots total={STEP_COUNT} current={step} />

      <div className="mt-8 flex-1">
        {step === 0 && (
          <StepShell title="Let's get to know you" subtitle="This shapes your daily budget.">
            <NumberField
              id="age"
              label="Age"
              suffix="years"
              value={age}
              onChange={setAge}
              autoFocus
            />
            <div>
              <p className="mb-2 text-sm font-medium text-ink">Sex</p>
              <div className="grid grid-cols-2 gap-2">
                {SEX_OPTIONS.map((option) => (
                  <ChoiceButton
                    key={option.value}
                    selected={sex === option.value}
                    onClick={() => setSex(option.value)}
                  >
                    {option.label}
                  </ChoiceButton>
                ))}
              </div>
            </div>
          </StepShell>
        )}

        {step === 1 && (
          <StepShell title="A couple of numbers" subtitle="We keep these private.">
            <NumberField
              id="height"
              label="Height"
              suffix="cm"
              value={heightCm}
              onChange={setHeightCm}
              autoFocus
            />
            <NumberField
              id="weight"
              label="Weight"
              suffix="kg"
              value={weightKg}
              onChange={setWeightKg}
            />
          </StepShell>
        )}

        {step === 2 && (
          <StepShell title="How active are you?" subtitle="On a typical week.">
            <div className="flex flex-col gap-2">
              {ACTIVITY_OPTIONS.map((option) => (
                <ChoiceButton
                  key={option.value}
                  selected={activity === option.value}
                  hint={option.hint}
                  onClick={() => setActivity(option.value)}
                  align="start"
                >
                  {option.label}
                </ChoiceButton>
              ))}
            </div>
          </StepShell>
        )}

        {step === 3 && (
          <StepShell title="What's your goal?" subtitle="No pressure — you can change this later.">
            <div className="flex flex-col gap-2">
              {GOAL_OPTIONS.map((option) => (
                <ChoiceButton
                  key={option.value}
                  selected={goalPace === option.value}
                  hint={option.hint}
                  onClick={() => setGoalPace(option.value)}
                  align="start"
                >
                  {option.label}
                </ChoiceButton>
              ))}
            </div>
          </StepShell>
        )}
      </div>

      {onboard.isError && (
        <p className="mb-3 text-center text-sm text-over">
          {onboard.error instanceof ApiError
            ? onboard.error.message
            : 'Could not save that — please try again.'}
        </p>
      )}

      <div className="flex items-center gap-3">
        {step > 0 && (
          <Button variant="ghost" onClick={() => setStep((value) => value - 1)}>
            Back
          </Button>
        )}
        <Button className="flex-1" onClick={next} disabled={!canAdvance || onboard.isPending}>
          {step < STEP_COUNT - 1 ? 'Continue' : onboard.isPending ? 'Setting up…' : 'Finish'}
        </Button>
      </div>
    </div>
  );
}

function ProgressDots({ total, current }: { total: number; current: number }) {
  return (
    <div className="flex items-center gap-1.5" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => (
        <div
          key={index}
          className={cn(
            'h-1.5 flex-1 rounded-full transition-colors',
            index <= current ? 'bg-accent' : 'bg-surface-sunken',
          )}
        />
      ))}
    </div>
  );
}

function StepShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="animate-rise">
      <h1 className="text-2xl font-bold text-ink">{title}</h1>
      <p className="mt-1 text-muted">{subtitle}</p>
      <div className="mt-6 flex flex-col gap-5">{children}</div>
    </div>
  );
}

function NumberField({
  id,
  label,
  suffix,
  value,
  onChange,
  autoFocus,
}: {
  id: string;
  label: string;
  suffix: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="flex items-center rounded-xl border border-border bg-surface px-4 focus-within:border-accent">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          autoFocus={autoFocus}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full bg-transparent py-3 text-ink outline-none"
        />
        <span className="text-sm text-muted">{suffix}</span>
      </div>
    </div>
  );
}

function ChoiceButton({
  selected,
  onClick,
  children,
  hint,
  align = 'center',
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  hint?: string;
  align?: 'center' | 'start';
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'rounded-xl border px-4 py-3 transition-colors',
        align === 'center' ? 'text-center' : 'text-left',
        selected
          ? 'border-accent bg-accent-soft text-accent-strong'
          : 'border-border bg-surface text-ink hover:bg-surface-sunken',
      )}
    >
      <span className="block font-medium">{children}</span>
      {hint !== undefined && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
    </button>
  );
}
