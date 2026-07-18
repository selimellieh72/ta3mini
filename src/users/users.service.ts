import { Injectable, NotFoundException } from '@nestjs/common';
import { User } from '@prisma/client';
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
  ) {}

  findById(id: string): Promise<User | null> {
    return this.repo.findById(id);
  }

  findByEmail(email: string): Promise<User | null> {
    return this.repo.findByEmail(email);
  }

  /** Find-or-create by email, provisioning the NotificationPref in one tx. */
  upsertByEmail(email: string): Promise<User> {
    return this.uow.run((tx) => this.repo.upsertByEmail(email, tx));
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
