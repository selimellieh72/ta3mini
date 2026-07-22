import { Injectable, NotFoundException } from '@nestjs/common';
import { User } from '@prisma/client';
import { unsubTokenFor } from '../common/utils/hash';
import { AppConfigService } from '../config/config.module';
import { UnitOfWork } from '../prisma/unit-of-work';
import { UsersRepository } from './users.repository';

// At most one lastActiveAt write per user per minute (US-14 throttle).
const ACTIVITY_THROTTLE_MS = 60 * 1000;

// Business layer for users. Holds no raw Prisma calls (rules/00); owns the
// transaction boundary for the multi-row upsert.
@Injectable()
export class UsersService {
  constructor(
    private readonly repo: UsersRepository,
    private readonly uow: UnitOfWork,
    private readonly config: AppConfigService,
  ) {}

  findById(id: string): Promise<User | null> {
    return this.repo.findById(id);
  }

  findByEmail(email: string): Promise<User | null> {
    return this.repo.findByEmail(email);
  }

  /**
   * Find-or-create by email, provisioning the NotificationPref in the same tx.
   * The stable unsubToken (hmac(userId), US-15) is computed here and handed to
   * the repository as plain data — the formula lives in one place (unsubTokenFor).
   */
  upsertByEmail(email: string): Promise<User> {
    return this.uow.run(async (tx) => {
      const user = await this.repo.upsertByEmail(email, tx);
      const unsubToken = unsubTokenFor(user.id, this.config.get('JWT_SECRET'));
      await this.repo.ensureNotificationPref(user.id, unsubToken, tx);
      return user;
    });
  }

  async getById(id: string): Promise<User> {
    const user = await this.repo.findById(id);
    if (!user) {
      throw new NotFoundException({ error: 'user_not_found' });
    }
    return user;
  }

  updateTimezone(userId: string, timezone: string): Promise<User> {
    return this.repo.updateTimezone(userId, timezone);
  }

  touchLastActive(userId: string, now: Date): Promise<User> {
    return this.repo.touchLastActive(userId, now);
  }

  /**
   * Record app activity for the cancel-nudge logic (US-14), throttled to at most
   * once per ACTIVITY_THROTTLE_MS. Fire-and-forget from the ActivityInterceptor.
   */
  registerActivity(userId: string, now: Date): Promise<boolean> {
    const staleBefore = new Date(now.getTime() - ACTIVITY_THROTTLE_MS);
    return this.repo.touchLastActiveThrottled(userId, now, staleBefore);
  }

  /** True once the user has completed onboarding (US-01). */
  static isOnboarded(user: User): boolean {
    return user.onboardedAt !== null;
  }
}
