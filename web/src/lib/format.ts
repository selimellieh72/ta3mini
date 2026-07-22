import type { RingStatus } from '@ta3mini/shared';

const numberFmt = new Intl.NumberFormat('en-US');

export function formatKcal(value: number): string {
  return numberFmt.format(Math.round(value));
}

export function formatGrams(value: number): string {
  return `${Math.round(value)}g`;
}

// A short, warm calendar label from a 'YYYY-MM-DD' local date. Parsed as a plain
// date (no timezone shifting) so the label matches the server's local day.
export function formatDayLabel(localDate: string): string {
  const [year, month, day] = localDate.split('-').map((part) => Number(part));
  if (year === undefined || month === undefined || day === undefined) {
    return localDate;
  }
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// A friendly clock label from an ISO timestamp (meal / message time).
export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export interface StatusStyle {
  ring: string;
  text: string;
  soft: string;
  border: string;
}

// Maps the ring status to theme tokens. `over` is warm amber-red — encouraging,
// never a guilt/error state (the product's core rule).
export function statusStyle(status: RingStatus): StatusStyle {
  switch (status) {
    case 'green':
      return {
        ring: 'var(--color-good)',
        text: 'text-good',
        soft: 'bg-good-soft',
        border: 'border-good',
      };
    case 'yellow':
      return {
        ring: 'var(--color-warn)',
        text: 'text-warn',
        soft: 'bg-warn-soft',
        border: 'border-warn',
      };
    case 'over':
      return {
        ring: 'var(--color-over)',
        text: 'text-over',
        soft: 'bg-over-soft',
        border: 'border-over',
      };
  }
}

const ENCOURAGING: Record<RingStatus, string> = {
  green: 'Right on track — nice pacing today.',
  yellow: "Getting close to your budget — you've got this.",
  over: "A little over today, and that's okay — tomorrow's a fresh plate.",
};

export function statusCaption(status: RingStatus): string {
  return ENCOURAGING[status];
}
