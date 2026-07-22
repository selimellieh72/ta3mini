import { Test } from '@nestjs/testing';
import { EmailKind } from '@prisma/client';
import { MagicLinkService } from '../auth/magic-link.service';
import { MailService } from '../mail/mail.service';
import { NotificationsRepository, ReminderCandidate } from './notifications.repository';
import { RemindersCron } from './reminders.cron';

const NOW = new Date('2026-07-18T10:00:00Z'); // 13:00 Beirut → the 13:00 slot is due

// A candidate whose 13:00 slot is due at NOW (not active, nothing sent, under cap).
const dueCandidate: ReminderCandidate = {
  userId: 'u1',
  email: 'user@example.com',
  timezone: 'Asia/Beirut',
  lastActiveAt: null,
  reminderEnabled: true,
  reminderHours: [13],
  reminderCapPerDay: 2,
  unsubscribedAt: null,
};

describe('RemindersCron', () => {
  let cron: RemindersCron;
  let repo: {
    findReminderCandidates: jest.Mock;
    reminderHoursSentToday: jest.Mock;
    findReminderState: jest.Mock;
    reserveSlot: jest.Mock;
  };
  let magicLink: { mintAutoLoginLink: jest.Mock };
  let mail: { sendReminder: jest.Mock };

  beforeEach(async () => {
    repo = {
      findReminderCandidates: jest.fn().mockResolvedValue([dueCandidate]),
      reminderHoursSentToday: jest.fn().mockResolvedValue([]),
      // Fresh-state recheck (F4): by default the state is unchanged since the
      // scan (still not active, enabled, subscribed), so the send proceeds.
      findReminderState: jest.fn().mockResolvedValue({
        reminderEnabled: true,
        unsubscribedAt: null,
        lastActiveAt: null,
      }),
      reserveSlot: jest.fn().mockResolvedValue(true),
    };
    magicLink = {
      mintAutoLoginLink: jest.fn().mockResolvedValue('https://app/auth/callback?token=x'),
    };
    mail = { sendReminder: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        RemindersCron,
        { provide: NotificationsRepository, useValue: repo },
        { provide: MagicLinkService, useValue: magicLink },
        { provide: MailService, useValue: mail },
      ],
    }).compile();
    cron = moduleRef.get(RemindersCron);
  });

  it('reserves the slot BEFORE minting the link and sending (strict order, D13)', async () => {
    const order: string[] = [];
    repo.reserveSlot.mockImplementation(async () => {
      order.push('reserve');
      return true;
    });
    magicLink.mintAutoLoginLink.mockImplementation(async () => {
      order.push('mint');
      return 'link';
    });
    mail.sendReminder.mockImplementation(async () => {
      order.push('send');
    });

    await cron.dispatch(NOW);

    expect(order).toEqual(['reserve', 'mint', 'send']);
    expect(repo.reserveSlot).toHaveBeenCalledWith('u1', EmailKind.REMINDER, '2026-07-18', 13);
    expect(mail.sendReminder).toHaveBeenCalledWith('user@example.com', 'link');
  });

  it('skips minting + sending when the reservation loses the race (P2002 → false)', async () => {
    repo.reserveSlot.mockResolvedValue(false);

    await cron.dispatch(NOW);

    expect(magicLink.mintAutoLoginLink).not.toHaveBeenCalled();
    expect(mail.sendReminder).not.toHaveBeenCalled();
  });

  it('does not throw the loop when a send fails after reservation (missed nudge beats double)', async () => {
    mail.sendReminder.mockRejectedValue(new Error('smtp down'));

    await expect(cron.dispatch(NOW)).resolves.toBeUndefined();
    expect(repo.reserveSlot).toHaveBeenCalledTimes(1);
    expect(mail.sendReminder).toHaveBeenCalledTimes(1);
  });

  it('continues the scan after one candidate throws', async () => {
    const other: ReminderCandidate = { ...dueCandidate, userId: 'u2', email: 'two@example.com' };
    repo.findReminderCandidates.mockResolvedValue([dueCandidate, other]);
    repo.reminderHoursSentToday.mockRejectedValueOnce(new Error('db blip'));

    await cron.dispatch(NOW);

    // u1 blew up on the sent-hours read; u2 still went through the full flow.
    expect(mail.sendReminder).toHaveBeenCalledTimes(1);
    expect(mail.sendReminder).toHaveBeenCalledWith('two@example.com', expect.any(String));
  });

  it('does not reserve or send when no slot is due', async () => {
    // reminderHours = [20] but local hour at NOW is 13 → nothing due.
    repo.findReminderCandidates.mockResolvedValue([{ ...dueCandidate, reminderHours: [20] }]);

    await cron.dispatch(NOW);

    expect(repo.reserveSlot).not.toHaveBeenCalled();
    expect(mail.sendReminder).not.toHaveBeenCalled();
  });

  it('re-checks fresh state and suppresses the nudge when the user went active after the scan (F4)', async () => {
    // The scan snapshot said "not active", but by reservation time the user
    // logged a meal today → fresh lastActiveAt lands inside today's local window.
    repo.findReminderState.mockResolvedValue({
      reminderEnabled: true,
      unsubscribedAt: null,
      lastActiveAt: new Date('2026-07-18T09:00:00Z'), // 12:00 Beirut — same local day as NOW
    });

    await cron.dispatch(NOW);

    expect(repo.findReminderState).toHaveBeenCalledWith('u1');
    expect(repo.reserveSlot).not.toHaveBeenCalled();
    expect(magicLink.mintAutoLoginLink).not.toHaveBeenCalled();
    expect(mail.sendReminder).not.toHaveBeenCalled();
  });

  it('re-checks fresh state and suppresses the nudge when the user unsubscribed after the scan (F4)', async () => {
    repo.findReminderState.mockResolvedValue({
      reminderEnabled: true,
      unsubscribedAt: new Date('2026-07-18T09:30:00Z'),
      lastActiveAt: null,
    });

    await cron.dispatch(NOW);

    expect(repo.reserveSlot).not.toHaveBeenCalled();
    expect(mail.sendReminder).not.toHaveBeenCalled();
  });
});
