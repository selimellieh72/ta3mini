import { Injectable } from '@nestjs/common';
import { DailySuggestion, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// The only class touching Prisma for the suggestions module (rules/00, D21).
// Queries only; the cached daily card is keyed by (userId, localDate) — one row
// per user per local day (US-08).
@Injectable()
export class SuggestionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Today's cached card if it exists. */
  findCard(userId: string, localDate: string): Promise<DailySuggestion | null> {
    return this.prisma.dailySuggestion.findUnique({
      where: { userId_localDate: { userId, localDate } },
    });
  }

  /**
   * Insert the freshly generated card. A concurrent second generation loses the
   * (userId, localDate) unique key (P2002); the service re-reads the winner.
   */
  createCard(
    userId: string,
    localDate: string,
    payload: Prisma.InputJsonValue,
  ): Promise<DailySuggestion> {
    return this.prisma.dailySuggestion.create({
      data: { userId, localDate, payload },
    });
  }
}
