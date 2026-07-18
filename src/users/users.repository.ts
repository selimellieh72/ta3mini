import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { AppConfigService } from '../config/config.module';
import { hmacSha256 } from '../common/utils/hash';
import { PrismaService } from '../prisma/prisma.service';
import { TxClient } from '../prisma/unit-of-work';

// The only class touching Prisma for the users module (rules/00, D21). Queries
// only; transaction boundaries are owned by UsersService via UnitOfWork.
@Injectable()
export class UsersRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  findById(id: string, tx?: TxClient): Promise<User | null> {
    return (tx ?? this.prisma).user.findUnique({ where: { id } });
  }

  findByEmail(email: string, tx?: TxClient): Promise<User | null> {
    return (tx ?? this.prisma).user.findUnique({ where: { email } });
  }

  /**
   * Find-or-create by email. New users get the default timezone (schema default
   * Asia/Beirut) and a NotificationPref row whose stable unsubToken is
   * hmac(userId) — created in the same call so the pref always exists (US-15).
   * Pass a `tx` to run inside the caller's transaction.
   */
  async upsertByEmail(email: string, tx?: TxClient): Promise<User> {
    const client = tx ?? this.prisma;
    const user = await client.user.upsert({
      where: { email },
      update: {},
      create: { email },
    });
    await client.notificationPref.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        unsubToken: hmacSha256(user.id, this.config.get('JWT_SECRET')),
      },
    });
    return user;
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
