import { Test } from '@nestjs/testing';
import { EmailKind } from '@prisma/client';
import { AppConfigService } from '../config/config.module';
import { MailService } from '../mail/mail.service';
import { NotificationsRepository, WeeklyCandidate } from './notifications.repository';
import { weeklyHighlight, WeeklyCron } from './weekly.cron';

// 2026-07-20 is a Monday. 07:00Z is 10:00 Beirut summer → past the 09:00 gate.
const MONDAY_10 = new Date('2026-07-20T07:00:00Z');
const SUNDAY = new Date('2026-07-19T07:00:00Z'); // Sunday 10:00 Beirut → not weekly day

const candidate: WeeklyCandidate = {
  userId: 'u1',
  email: 'user@example.com',
  timezone: 'Asia/Beirut',
  weeklyEnabled: true,
  unsubscribedAt: null,
  unsubToken: 'tok-1',
};

describe('WeeklyCron', () => {
  let cron: WeeklyCron;
  let repo: {
    findWeeklyCandidates: jest.Mock;
    hasRecentWeekly: jest.Mock;
    findWeeklyState: jest.Mock;
    reserveSlot: jest.Mock;
    countDaysLogged: jest.Mock;
  };
  let mail: { sendWeekly: jest.Mock };
  let config: { get: jest.Mock };

  beforeEach(async () => {
    repo = {
      findWeeklyCandidates: jest.fn().mockResolvedValue([candidate]),
      hasRecentWeekly: jest.fn().mockResolvedValue(false),
      // Fresh-state recheck (F4): unchanged since the scan by default, so it sends.
      findWeeklyState: jest.fn().mockResolvedValue({ weeklyEnabled: true, unsubscribedAt: null }),
      reserveSlot: jest.fn().mockResolvedValue(true),
      countDaysLogged: jest.fn().mockResolvedValue(4),
    };
    mail = { sendWeekly: jest.fn().mockResolvedValue(undefined) };
    config = { get: jest.fn().mockReturnValue('https://app.example.com') };

    const moduleRef = await Test.createTestingModule({
      providers: [
        WeeklyCron,
        { provide: NotificationsRepository, useValue: repo },
        { provide: MailService, useValue: mail },
        { provide: AppConfigService, useValue: config },
      ],
    }).compile();
    cron = moduleRef.get(WeeklyCron);
  });

  it('reserves BEFORE sending, with localHour 9 and the unsubscribe URL (D13)', async () => {
    const order: string[] = [];
    repo.reserveSlot.mockImplementation(async () => {
      order.push('reserve');
      return true;
    });
    mail.sendWeekly.mockImplementation(async () => {
      order.push('send');
    });

    await cron.dispatch(MONDAY_10);

    expect(order).toEqual(['reserve', 'send']);
    expect(repo.reserveSlot).toHaveBeenCalledWith('u1', EmailKind.WEEKLY, '2026-07-20', 9);
    expect(mail.sendWeekly).toHaveBeenCalledWith(
      'user@example.com',
      { daysLogged: 4, highlight: expect.any(String) },
      'https://app.example.com/notifications/unsubscribe?token=tok-1',
    );
  });

  it('does nothing before the local Monday 09:00 window', async () => {
    await cron.dispatch(SUNDAY);
    expect(repo.reserveSlot).not.toHaveBeenCalled();
    expect(mail.sendWeekly).not.toHaveBeenCalled();
  });

  it('skips when a WEEKLY was already sent within the dedup window', async () => {
    repo.hasRecentWeekly.mockResolvedValue(true);
    await cron.dispatch(MONDAY_10);
    expect(repo.reserveSlot).not.toHaveBeenCalled();
    expect(mail.sendWeekly).not.toHaveBeenCalled();
  });

  it('skips minting + sending when the reservation loses the race', async () => {
    repo.reserveSlot.mockResolvedValue(false);
    await cron.dispatch(MONDAY_10);
    expect(repo.countDaysLogged).not.toHaveBeenCalled();
    expect(mail.sendWeekly).not.toHaveBeenCalled();
  });

  it('does not throw the loop when a send fails after reservation', async () => {
    mail.sendWeekly.mockRejectedValue(new Error('smtp down'));
    await expect(cron.dispatch(MONDAY_10)).resolves.toBeUndefined();
    expect(repo.reserveSlot).toHaveBeenCalledTimes(1);
  });

  it('re-checks fresh state and suppresses the recap when the user unsubscribed after the scan (F4)', async () => {
    repo.findWeeklyState.mockResolvedValue({
      weeklyEnabled: true,
      unsubscribedAt: new Date('2026-07-20T06:30:00Z'),
    });

    await cron.dispatch(MONDAY_10);

    expect(repo.findWeeklyState).toHaveBeenCalledWith('u1');
    expect(repo.reserveSlot).not.toHaveBeenCalled();
    expect(mail.sendWeekly).not.toHaveBeenCalled();
  });

  it('re-checks fresh state and suppresses the recap when weekly was disabled after the scan (F4)', async () => {
    repo.findWeeklyState.mockResolvedValue({ weeklyEnabled: false, unsubscribedAt: null });

    await cron.dispatch(MONDAY_10);

    expect(repo.reserveSlot).not.toHaveBeenCalled();
    expect(mail.sendWeekly).not.toHaveBeenCalled();
  });
});

describe('weeklyHighlight', () => {
  it('stays positive at every logging level (guilt-free, US-15)', () => {
    expect(weeklyHighlight(6)).toContain('consistency');
    expect(weeklyHighlight(1)).toContain('1 day');
    expect(weeklyHighlight(3)).toContain('3 days');
    expect(weeklyHighlight(0)).toContain('fresh week');
  });
});
