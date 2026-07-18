import { Injectable } from '@nestjs/common';
import { ActivityLevel, GoalPace, Profile, Sex } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TxClient } from '../prisma/unit-of-work';

// The full set of Profile answers written on onboarding or a (merged) edit.
export interface ProfileWriteData {
  age: number;
  sex: Sex;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goalPace: GoalPace;
}

// The only class touching Prisma for the profile module (rules/00, D21). Queries
// only. Module-scoped, not table-scoped: it also flags User.onboardedAt and
// reads User.timezone (both needed by onboarding) without importing users.
@Injectable()
export class ProfileRepository {
  constructor(private readonly prisma: PrismaService) {}

  find(userId: string, tx?: TxClient): Promise<Profile | null> {
    return (tx ?? this.prisma).profile.findUnique({ where: { userId } });
  }

  upsert(userId: string, data: ProfileWriteData, tx?: TxClient): Promise<Profile> {
    return (tx ?? this.prisma).profile.upsert({
      where: { userId },
      update: data,
      create: { userId, ...data },
    });
  }

  /** Stamp onboardedAt only while still null — the original time survives re-onboarding (US-03). */
  async markOnboarded(userId: string, now: Date, tx?: TxClient): Promise<void> {
    await (tx ?? this.prisma).user.updateMany({
      where: { id: userId, onboardedAt: null },
      data: { onboardedAt: now },
    });
  }

  /** The user's IANA timezone, needed to key today's Day (module-scoped read, D21). */
  async getUserTimezone(userId: string, tx?: TxClient): Promise<string | null> {
    const user = await (tx ?? this.prisma).user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return user?.timezone ?? null;
  }
}
