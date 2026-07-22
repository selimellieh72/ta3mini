import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NotificationPref } from '@prisma/client';
import { unsubTokenFor } from '../common/utils/hash';
import { AppConfigService } from '../config/config.module';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService, ReminderContext, shouldSendReminder } from './notifications.service';

const BEIRUT = 'Asia/Beirut';

// A day in summer (Beirut EEST, UTC+3): 10:00Z is 13:00 local, so the 13:00 slot
// is exactly due. This is the timezone the whole reminder decision hinges on.
const NOW = new Date('2026-07-18T10:00:00Z'); // 13:00 Beirut

function ctx(overrides: Partial<ReminderContext> = {}): ReminderContext {
  return {
    reminderEnabled: true,
    unsubscribedAt: null,
    reminderHours: [13, 20],
    reminderCapPerDay: 2,
    timezone: BEIRUT,
    lastActiveAt: null,
    sentHoursToday: [],
    ...overrides,
  };
}

describe('shouldSendReminder (pure, fixed clock)', () => {
  it('fires the due slot: 13:00 local hour reached, unsent', () => {
    expect(shouldSendReminder(ctx(), NOW)).toEqual({ send: true, slotHour: 13 });
  });

  it('skips a slot already sent today', () => {
    expect(shouldSendReminder(ctx({ sentHoursToday: [13] }), NOW)).toEqual({ send: false });
  });

  it('fires the earliest still-unsent reached slot (chronological catch-up)', () => {
    // At 20:00 local both 13 and 20 are reached; 13 already sent → 20 fires.
    const at20 = new Date('2026-07-18T17:00:00Z'); // 20:00 Beirut
    expect(shouldSendReminder(ctx({ sentHoursToday: [13] }), at20)).toEqual({
      send: true,
      slotHour: 20,
    });
  });

  it('skips when the cap is already reached', () => {
    expect(shouldSendReminder(ctx({ reminderCapPerDay: 1, sentHoursToday: [13] }), NOW)).toEqual({
      send: false,
    });
  });

  it('skips when the user was active today (nudges cancelled, D5)', () => {
    // 08:00Z on 07-18 is 11:00 Beirut same local day → inside today's window.
    const activeToday = new Date('2026-07-18T08:00:00Z');
    expect(shouldSendReminder(ctx({ lastActiveAt: activeToday }), NOW)).toEqual({ send: false });
  });

  it('still fires when the last activity was yesterday (outside today window)', () => {
    // 2026-07-17T05:00:00Z is 08:00 Beirut on 07-17 → previous local day.
    const activeYesterday = new Date('2026-07-17T05:00:00Z');
    expect(shouldSendReminder(ctx({ lastActiveAt: activeYesterday }), NOW)).toEqual({
      send: true,
      slotHour: 13,
    });
  });

  it('skips when reminders are disabled', () => {
    expect(shouldSendReminder(ctx({ reminderEnabled: false }), NOW)).toEqual({ send: false });
  });

  it('skips when unsubscribed', () => {
    expect(shouldSendReminder(ctx({ unsubscribedAt: new Date() }), NOW)).toEqual({ send: false });
  });

  it('skips before any slot hour is reached (timezone edge: UTC 09:00 = Beirut 12:00)', () => {
    // One hour earlier the local hour is 12 — the 13:00 slot is not yet due.
    const beforeSlot = new Date('2026-07-18T09:00:00Z'); // 12:00 Beirut
    expect(shouldSendReminder(ctx(), beforeSlot)).toEqual({ send: false });
  });
});

describe('NotificationsService', () => {
  let service: NotificationsService;
  let repo: {
    findByUserId: jest.Mock;
    upsert: jest.Mock;
    findByUnsubToken: jest.Mock;
    setUnsubscribed: jest.Mock;
  };

  const pref: NotificationPref = {
    userId: 'u1',
    reminderEnabled: true,
    reminderHours: [13, 20],
    reminderCapPerDay: 2,
    weeklyEnabled: true,
    unsubscribedAt: null,
    unsubToken: 'tok-1',
    updatedAt: new Date(),
  };

  const SECRET = 'test-jwt-secret';
  const tokenFor = (userId: string): string => unsubTokenFor(userId, SECRET);

  beforeEach(async () => {
    repo = {
      findByUserId: jest.fn(),
      upsert: jest.fn(),
      findByUnsubToken: jest.fn(),
      setUnsubscribed: jest.fn(),
    };
    const config = { get: jest.fn((key: string) => (key === 'JWT_SECRET' ? SECRET : '')) };
    const moduleRef = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: NotificationsRepository, useValue: repo },
        { provide: AppConfigService, useValue: config },
      ],
    }).compile();
    service = moduleRef.get(NotificationsService);
  });

  it('returns existing prefs without provisioning defaults', async () => {
    repo.findByUserId.mockResolvedValue(pref);
    const result = await service.getPrefs('u1');
    expect(result).toBe(pref);
    expect(repo.upsert).not.toHaveBeenCalled();
  });

  it('lazily provisions defaults with the stable unsub token when no prefs row exists', async () => {
    repo.findByUserId.mockResolvedValue(null);
    repo.upsert.mockResolvedValue(pref);
    const result = await service.getPrefs('u1');
    // Service computes the token (unsubTokenFor) and passes it in as plain data.
    expect(repo.upsert).toHaveBeenCalledWith('u1', {}, tokenFor('u1'));
    expect(result).toBe(pref);
  });

  it('applies a partial update via upsert, still supplying the unsub token', async () => {
    const updated = { ...pref, reminderCapPerDay: 1 };
    repo.upsert.mockResolvedValue(updated);
    const result = await service.updatePrefs('u1', { reminderCapPerDay: 1 });
    expect(repo.upsert).toHaveBeenCalledWith('u1', { reminderCapPerDay: 1 }, tokenFor('u1'));
    expect(result).toBe(updated);
  });

  it('unsubscribes idempotently: stamps only when not already unsubscribed', async () => {
    repo.findByUnsubToken.mockResolvedValue(pref);
    await service.unsubscribe('tok-1');
    expect(repo.setUnsubscribed).toHaveBeenCalledWith('u1', expect.any(Date));
  });

  it('is a no-op on a second unsubscribe click', async () => {
    repo.findByUnsubToken.mockResolvedValue({ ...pref, unsubscribedAt: new Date() });
    await service.unsubscribe('tok-1');
    expect(repo.setUnsubscribed).not.toHaveBeenCalled();
  });

  it('throws 404 not_found for an unknown token (no existence leak)', async () => {
    repo.findByUnsubToken.mockResolvedValue(null);
    await expect(service.unsubscribe('nope')).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.setUnsubscribed).not.toHaveBeenCalled();
  });
});
