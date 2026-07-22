import { dayWindowUtc, localDate, localDateDaysAgo, localHour, localWeekday } from './local-day';

const BEIRUT = 'Asia/Beirut';

describe('localDate', () => {
  it('rolls a late-evening UTC instant into the NEXT Beirut day in summer (UTC+3)', () => {
    // 21:30Z in July is 00:30 the next day in Beirut (EEST, +03).
    expect(localDate(BEIRUT, new Date('2026-07-18T21:30:00Z'))).toBe('2026-07-19');
  });

  it('keeps a late-evening UTC instant on the SAME Beirut day in winter (UTC+2)', () => {
    // The identical wall-clock UTC time in January is 23:30 same day (EET, +02).
    // This winter/summer split is the DST hazard the localDate string kills.
    expect(localDate(BEIRUT, new Date('2026-01-15T21:30:00Z'))).toBe('2026-01-15');
  });

  it('rolls over an hour later in winter (22:30Z → next day)', () => {
    expect(localDate(BEIRUT, new Date('2026-01-15T22:30:00Z'))).toBe('2026-01-16');
  });

  it('stays on the same summer day just before midnight', () => {
    expect(localDate(BEIRUT, new Date('2026-07-18T20:00:00Z'))).toBe('2026-07-18');
  });

  it('is offset-free in UTC', () => {
    expect(localDate('UTC', new Date('2026-07-18T21:30:00Z'))).toBe('2026-07-18');
  });
});

describe('localHour', () => {
  it('returns the Beirut wall-clock hour (00:30 local in summer → 0)', () => {
    expect(localHour(BEIRUT, new Date('2026-07-18T21:30:00Z'))).toBe(0);
  });

  it('returns 23 for 21:00Z in summer', () => {
    expect(localHour(BEIRUT, new Date('2026-07-18T20:00:00Z'))).toBe(23);
  });
});

describe('localWeekday', () => {
  it('returns Monday=1 for a Monday morning in Beirut', () => {
    // 2026-07-20 is a Monday; 06:00Z is 09:00 Beirut summer.
    expect(localWeekday(BEIRUT, new Date('2026-07-20T06:00:00Z'))).toBe(1);
  });

  it('rolls into the next weekday across the local midnight boundary', () => {
    // 21:30Z Sun 07-19 is 00:30 Mon 07-20 in Beirut summer → Monday (1)…
    expect(localWeekday(BEIRUT, new Date('2026-07-19T21:30:00Z'))).toBe(1);
    // …but one hour earlier is still Sunday (7) locally.
    expect(localWeekday(BEIRUT, new Date('2026-07-19T20:30:00Z'))).toBe(7);
  });
});

describe('localDateDaysAgo', () => {
  it('subtracts calendar days anchored on the LOCAL date, not the UTC date', () => {
    expect(localDateDaysAgo(BEIRUT, new Date('2026-07-20T06:00:00Z'), 7)).toBe('2026-07-13');
    // 21:30Z 07-18 is already 07-19 in Beirut summer, so 1 day ago = 07-18.
    expect(localDateDaysAgo(BEIRUT, new Date('2026-07-18T21:30:00Z'), 1)).toBe('2026-07-18');
  });

  it('spans a DST divide by whole calendar days, not a fixed 24h', () => {
    // Late March straddles Beirut's spring-forward; 7 days back still lands right.
    expect(localDateDaysAgo(BEIRUT, new Date('2026-03-30T10:00:00Z'), 7)).toBe('2026-03-23');
  });
});

describe('dayWindowUtc', () => {
  it('bounds a summer Beirut day as [00:00, next 00:00) in UTC', () => {
    const { start, end } = dayWindowUtc(BEIRUT, '2026-07-18');
    expect(start.toISOString()).toBe('2026-07-17T21:00:00.000Z');
    expect(end.toISOString()).toBe('2026-07-18T21:00:00.000Z');
  });

  it('is half-open: start maps to the day, end maps to the next day', () => {
    const { start, end } = dayWindowUtc(BEIRUT, '2026-07-18');
    expect(localDate(BEIRUT, start)).toBe('2026-07-18');
    expect(localDate(BEIRUT, new Date(end.getTime() - 1))).toBe('2026-07-18');
    expect(localDate(BEIRUT, end)).toBe('2026-07-19');
  });

  it('shifts the UTC boundary by one hour across the DST divide', () => {
    // Winter day starts at +02 (22:00Z prev day); summer day starts at +03
    // (21:00Z prev day). Same tz, one-hour difference = DST applied correctly.
    expect(dayWindowUtc(BEIRUT, '2026-01-15').start.toISOString()).toBe('2026-01-14T22:00:00.000Z');
    expect(dayWindowUtc(BEIRUT, '2026-07-18').start.toISOString()).toBe('2026-07-17T21:00:00.000Z');
  });
});
