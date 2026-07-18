import { Injectable } from '@nestjs/common';
import { MagicLinkPurpose, MagicLinkToken } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TxClient } from '../prisma/unit-of-work';

export interface CreateTokenInput {
  email: string;
  tokenHash: string;
  purpose: MagicLinkPurpose;
  expiresAt: Date;
}

// What a successful consume yields — enough to route the callback (rules/10 #4).
export interface ConsumedToken {
  email: string;
  purpose: MagicLinkPurpose;
}

// The only class touching Prisma for magic-link tokens (rules/00, D21). Queries
// only; the issuance transaction + advisory lock are orchestrated by the service
// via UnitOfWork.
@Injectable()
export class MagicLinkRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Per-email Postgres advisory xact lock (D16). MUST run inside a transaction —
   * the lock releases on commit/rollback. Serializes concurrent issuance so two
   * valid tokens can never coexist for one email.
   */
  async acquireEmailLock(email: string, tx: TxClient): Promise<void> {
    // ::text casts the function's `void` result to a Prisma-deserializable type.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${email}))::text`;
  }

  /** True if an un-consumed, un-invalidated, unexpired token created after `since` exists. */
  async hasRecentValidToken(
    email: string,
    purpose: MagicLinkPurpose,
    since: Date,
    now: Date,
    tx: TxClient,
  ): Promise<boolean> {
    const found = await tx.magicLinkToken.findFirst({
      where: {
        email,
        purpose,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
        createdAt: { gt: since },
      },
      select: { id: true },
    });
    return found !== null;
  }

  /** Invalidate all prior un-consumed tokens of one purpose for an email (US-02). */
  async invalidatePriorTokens(
    email: string,
    purpose: MagicLinkPurpose,
    now: Date,
    tx: TxClient,
  ): Promise<void> {
    await tx.magicLinkToken.updateMany({
      where: { email, purpose, consumedAt: null, invalidatedAt: null },
      data: { invalidatedAt: now },
    });
  }

  create(input: CreateTokenInput, tx: TxClient): Promise<MagicLinkToken> {
    return tx.magicLinkToken.create({ data: input });
  }

  /**
   * Atomically consume a token by hash (rules/10 #4). The guarded `updateMany`
   * is the single race-proof gate: it flips `consumedAt` only when the token is
   * un-consumed, un-invalidated, and unexpired. `count === 1` means we won;
   * anything else (missing, already used, invalidated, expired, or lost a
   * concurrent race) yields null. The prior read only fetches the immutable
   * email/purpose to route the callback.
   */
  async consume(tokenHash: string, now: Date, tx?: TxClient): Promise<ConsumedToken | null> {
    const client = tx ?? this.prisma;
    const token = await client.magicLinkToken.findUnique({
      where: { tokenHash },
      select: { email: true, purpose: true },
    });
    if (token === null) {
      return null;
    }
    const result = await client.magicLinkToken.updateMany({
      where: {
        tokenHash,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });
    return result.count === 1 ? token : null;
  }
}
