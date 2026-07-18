import { Injectable } from '@nestjs/common';
import { Day, Profile } from '@prisma/client';
import { Budget } from '../common/utils/mifflin';
import { PrismaService } from '../prisma/prisma.service';
import { TxClient } from '../prisma/unit-of-work';

// What createDay needs: the day key plus the frozen budget snapshot.
export interface CreateDayData {
  userId: string;
  localDate: string;
  budgetKcal: number;
  proteinTargetG: number;
  carbTargetG: number;
  fatTargetG: number;
}

// The only class touching Prisma for the days module (rules/00, D21). Queries
// only; transaction boundaries stay with callers via the optional `tx`.
// Module-scoped, not table-scoped: it reads Profile for ensureDay without
// importing the profile module, which keeps the module DAG intact.
@Injectable()
export class DaysRepository {
  constructor(private readonly prisma: PrismaService) {}

  findDay(userId: string, localDate: string, tx?: TxClient): Promise<Day | null> {
    return (tx ?? this.prisma).day.findUnique({
      where: { userId_localDate: { userId, localDate } },
    });
  }

  createDay(data: CreateDayData, tx?: TxClient): Promise<Day> {
    return (tx ?? this.prisma).day.create({ data });
  }

  /** Overwrite the four budget columns of one Day (US-04 PATCH path). */
  updateDayBudget(dayId: string, budget: Budget, tx?: TxClient): Promise<Day> {
    return (tx ?? this.prisma).day.update({
      where: { id: dayId },
      data: budget,
    });
  }

  /** The user's Profile for ensureDay's budget calc (module-scoped read, D21). */
  findProfileForUser(userId: string, tx?: TxClient): Promise<Profile | null> {
    return (tx ?? this.prisma).profile.findUnique({ where: { userId } });
  }

  /**
   * The user's IANA timezone — needed to key today's Day when the caller only
   * has a userId (meals write, GET /home). Module-scoped read of User (D21),
   * mirroring findProfileForUser.
   */
  async getUserTimezone(userId: string, tx?: TxClient): Promise<string | null> {
    const user = await (tx ?? this.prisma).user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return user?.timezone ?? null;
  }
}
