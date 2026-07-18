import { DateTime } from 'luxon';

// The app's #1 correctness risk (rules/40): all day-scoped rows key on a
// 'YYYY-MM-DD' string computed in the user's timezone at write time. Never do
// tz math inline elsewhere — always go through this module.

const DATE_FORMAT = 'yyyy-MM-dd';

/** Local calendar date ('YYYY-MM-DD') for `now` in the given IANA timezone. */
export function localDate(timezone: string, now: Date): string {
  return DateTime.fromJSDate(now, { zone: timezone }).toFormat(DATE_FORMAT);
}

/** Local hour (0-23) for `now` in the given IANA timezone. */
export function localHour(timezone: string, now: Date): number {
  return DateTime.fromJSDate(now, { zone: timezone }).hour;
}

/** UTC instant window [start, end) covering one local calendar day. */
export interface DayWindow {
  start: Date;
  end: Date;
}

/**
 * The UTC instants bounding a local day. `end` is the start of the next local
 * day, so the window is half-open [start, end). Handles DST-shortened/lengthened
 * days because it advances by one calendar day, not a fixed 24h.
 */
export function dayWindowUtc(timezone: string, date: string): DayWindow {
  const start = DateTime.fromISO(date, { zone: timezone }).startOf('day');
  const end = start.plus({ days: 1 });
  return { start: start.toJSDate(), end: end.toJSDate() };
}
