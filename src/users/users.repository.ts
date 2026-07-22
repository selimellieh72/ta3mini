import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TxClient } from '../prisma/unit-of-work';

// The only class touching Prisma for the users module (rules/00, D21). Queries
// only; transaction boundaries are owned by UsersService via UnitOfWork.
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string, tx?: TxClient): Promise<User | null> {
    return (tx ?? this.prisma).user.findUnique({ where: { id } });
  }

  findByEmail(email: string, tx?: TxClient): Promise<User | null> {
    return (tx ?? this.prisma).user.findUnique({ where: { email } });
  }

  /**
   * Find-or-create by email; new users get the schema-default timezone
   * (Asia/Beirut). Pair with {@link ensureNotificationPref} inside one tx so the
   * NotificationPref always exists (US-15). Pass a `tx` to run inside the
   * caller's transaction.
   */
  upsertByEmail(email: string, tx?: TxClient): Promise<User> {
    return (tx ?? this.prisma).user.upsert({
      where: { email },
      update: {},
      create: { email },
    });
  }

  /**
   * Provision the NotificationPref row for a user on first sight, stamping the
   * caller-supplied stable `unsubToken` (US-15). Idempotent: an existing row is
   * left untouched. The token is computed by the service (unsubTokenFor) — this
   * repository holds no business rule (D21).
   */
  async ensureNotificationPref(userId: string, unsubToken: string, tx?: TxClient): Promise<void> {
    await (tx ?? this.prisma).notificationPref.upsert({
      where: { userId },
      update: {},
      create: { userId, unsubToken },
    });
  }

  updateTimezone(userId: string, timezone: string, tx?: TxClient): Promise<User> {
    return (tx ?? this.prisma).user.update({
      where: { id: userId },
      data: { timezone },
    });
  }

  touchLastActive(userId: string, now: Date, tx?: TxClient): Promise<User> {
    return (tx ?? this.prisma).user.update({
      where: { id: userId },
      data: { lastActiveAt: now },
    });
  }

  /**
   * Throttled activity stamp for the ActivityInterceptor (US-14). A single
   * guarded updateMany that writes `now` only when lastActiveAt is null or
   * older than `staleBefore` — one query, no read, race-safe. Returns whether a
   * row was actually stamped (false = throttled or user gone).
   */
  async touchLastActiveThrottled(
    userId: string,
    now: Date,
    staleBefore: Date,
    tx?: TxClient,
  ): Promise<boolean> {
    const result = await (tx ?? this.prisma).user.updateMany({
      where: {
        id: userId,
        OR: [{ lastActiveAt: null }, { lastActiveAt: { lt: staleBefore } }],
      },
      data: { lastActiveAt: now },
    });
    return result.count === 1;
  }
}
