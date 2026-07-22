import { useNavigate } from 'react-router-dom';
import type { NotificationPrefsResponse } from '@ta3mini/shared';
import { useLogout, useMe, usePrefs, useUpdatePrefs, useUpdateTimezone } from '../api/hooks';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ErrorState } from '../components/StateViews';
import { Skeleton } from '../components/Skeleton';
import { cn } from '../lib/cn';

const COMMON_TIMEZONES = [
  'Asia/Beirut',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'UTC',
];

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export function SettingsPage() {
  const me = useMe();
  const prefs = usePrefs();

  if (me.isPending || prefs.isPending) {
    return <SettingsSkeleton />;
  }
  if (me.isError || prefs.isError) {
    return (
      <ErrorState
        onRetry={() => {
          void me.refetch();
          void prefs.refetch();
        }}
      />
    );
  }

  return <SettingsView prefs={prefs.data} timezone={me.data.timezone} email={me.data.email} />;
}

function SettingsView({
  prefs,
  timezone,
  email,
}: {
  prefs: NotificationPrefsResponse;
  timezone: string;
  email: string;
}) {
  const navigate = useNavigate();
  const updatePrefs = useUpdatePrefs();
  const updateTimezone = useUpdateTimezone();
  const logout = useLogout();

  const busy = updatePrefs.isPending;

  const toggleHour = (hour: number) => {
    const next = prefs.reminderHours.includes(hour)
      ? prefs.reminderHours.filter((value) => value !== hour)
      : [...prefs.reminderHours, hour].sort((a, b) => a - b);
    updatePrefs.mutate({ reminderHours: next });
  };

  const adjustCap = (delta: number) => {
    updatePrefs.mutate({ reminderCapPerDay: Math.max(0, prefs.reminderCapPerDay + delta) });
  };

  const timezoneOptions = COMMON_TIMEZONES.includes(timezone)
    ? COMMON_TIMEZONES
    : [timezone, ...COMMON_TIMEZONES];

  const doLogout = () => {
    logout.mutate(undefined, { onSuccess: () => navigate('/login', { replace: true }) });
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-ink">Settings</h1>

      {prefs.unsubscribed && (
        <Card className="bg-warn-soft">
          <p className="text-sm text-ink">
            <span aria-hidden="true">✉️ </span>You unsubscribed from emails. Turning reminders on
            below re-enables them.
          </p>
        </Card>
      )}

      <section>
        <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">
          Reminders
        </h2>
        <Card className="flex flex-col gap-4">
          <ToggleRow
            label="Daily reminders"
            hint="A gentle nudge to log your meals."
            checked={prefs.reminderEnabled}
            disabled={busy}
            onChange={() => updatePrefs.mutate({ reminderEnabled: !prefs.reminderEnabled })}
          />

          {prefs.reminderEnabled && (
            <>
              <div>
                <p className="mb-2 text-sm font-medium text-ink">Reminder times</p>
                <div className="grid grid-cols-6 gap-1.5">
                  {HOURS.map((hour) => {
                    const active = prefs.reminderHours.includes(hour);
                    return (
                      <button
                        key={hour}
                        type="button"
                        onClick={() => toggleHour(hour)}
                        disabled={busy}
                        aria-pressed={active}
                        aria-label={formatHour(hour)}
                        className={cn(
                          'rounded-lg py-1.5 text-xs font-medium tabular-nums transition-colors disabled:opacity-50',
                          active
                            ? 'bg-accent text-on-accent'
                            : 'bg-surface-sunken text-muted hover:text-ink',
                        )}
                      >
                        {formatHourShort(hour)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-ink">Max per day</p>
                  <p className="text-xs text-muted">Cap how many nudges you get.</p>
                </div>
                <div className="flex items-center gap-3">
                  <Stepper
                    label="Decrease cap"
                    onClick={() => adjustCap(-1)}
                    disabled={busy || prefs.reminderCapPerDay <= 0}
                  >
                    −
                  </Stepper>
                  <span className="w-5 text-center font-semibold tabular-nums text-ink">
                    {prefs.reminderCapPerDay}
                  </span>
                  <Stepper label="Increase cap" onClick={() => adjustCap(1)} disabled={busy}>
                    +
                  </Stepper>
                </div>
              </div>
            </>
          )}
        </Card>
      </section>

      <section>
        <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">
          Weekly recap
        </h2>
        <Card>
          <ToggleRow
            label="Weekly summary email"
            hint="A friendly Sunday round-up."
            checked={prefs.weeklyEnabled}
            disabled={busy}
            onChange={() => updatePrefs.mutate({ weeklyEnabled: !prefs.weeklyEnabled })}
          />
        </Card>
      </section>

      <section>
        <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">
          Time zone
        </h2>
        <Card>
          <label htmlFor="timezone" className="mb-1 block text-sm text-muted">
            Used to know when your day starts and ends.
          </label>
          <select
            id="timezone"
            value={timezone}
            disabled={updateTimezone.isPending}
            onChange={(event) => updateTimezone.mutate(event.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-ink outline-none focus:border-accent"
          >
            {timezoneOptions.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </Card>
      </section>

      <section>
        <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">
          Account
        </h2>
        <Card className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted">Signed in as</p>
            <p className="truncate font-medium text-ink">{email}</p>
          </div>
          <Button variant="danger" size="sm" onClick={doLogout} disabled={logout.isPending}>
            {logout.isPending ? 'Logging out…' : 'Log out'}
          </Button>
        </Card>
      </section>
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={onChange}
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50',
          checked ? 'bg-accent' : 'bg-surface-sunken',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow-soft transition-transform',
            checked ? 'translate-x-[22px]' : 'translate-x-0.5',
          )}
        />
      </button>
    </div>
  );
}

function Stepper({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-sunken text-lg font-semibold text-ink transition-colors hover:bg-border disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function formatHour(hour: number): string {
  const period = hour < 12 ? 'AM' : 'PM';
  const base = hour % 12 === 0 ? 12 : hour % 12;
  return `${base} ${period}`;
}

function formatHourShort(hour: number): string {
  const period = hour < 12 ? 'a' : 'p';
  const base = hour % 12 === 0 ? 12 : hour % 12;
  return `${base}${period}`;
}

function SettingsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-40 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-24 w-full rounded-card" />
    </div>
  );
}
