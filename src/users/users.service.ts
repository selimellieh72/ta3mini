import { Injectable, NotFoundException } from '@nestjs/common';
import { User } from '@prisma/client';
import { UnitOfWork } from '../prisma/unit-of-work';
import { UsersRepository } from './users.repository';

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

  /** True once the user has completed onboarding (US-01). */
  static isOnboarded(user: User): boolean {
    return user.onboardedAt !== null;
  }
}
