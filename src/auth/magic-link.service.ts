import { Injectable } from '@nestjs/common';
import { MagicLinkPurpose } from '@prisma/client';
import { sha256, randomToken } from '../common/utils/hash';
import { AppConfigService } from '../config/config.module';
import { UnitOfWork } from '../prisma/unit-of-work';
import { AUTO_LOGIN_TTL_MS, LOGIN_TTL_MS, RESEND_THROTTLE_MS } from './auth.constants';
import { ConsumedToken, MagicLinkRepository } from './magic-link.repository';
import { normalizeEmail } from './normalize-email';

// Create / verify / invalidate magic-link tokens (rules/10 #4/#5). Only the
// sha256 of a token is ever stored; the raw token lives only in the returned
// callback link. Owns the issuance transaction + advisory lock (D16).
@Injectable()
export class MagicLinkService {
  constructor(
    private readonly repo: MagicLinkRepository,
    private readonly uow: UnitOfWork,
    private readonly config: AppConfigService,
  ) {}

  /**
   * Issue a LOGIN link (15 min, single-use). Under a per-email advisory lock:
   * skip silently if a valid LOGIN token was created <30s ago, otherwise
   * invalidate prior LOGIN tokens and mint a new one. Returns the callback link
   * (raw token embedded), or null when throttled.
   */
  async issueLoginLink(rawEmail: string): Promise<string | null> {
    const email = normalizeEmail(rawEmail);
    const now = new Date();
    const raw = await this.uow.run(async (tx) => {
      await this.repo.acquireEmailLock(email, tx);
      const throttled = await this.repo.hasRecentValidToken(
        email,
        MagicLinkPurpose.LOGIN,
        new Date(now.getTime() - RESEND_THROTTLE_MS),
        now,
        tx,
      );
      if (throttled) {
        return null;
      }
      await this.repo.invalidatePriorTokens(email, MagicLinkPurpose.LOGIN, now, tx);
      const token = randomToken();
      await this.repo.create(
        {
          email,
          tokenHash: sha256(token),
          purpose: MagicLinkPurpose.LOGIN,
          expiresAt: new Date(now.getTime() + LOGIN_TTL_MS),
        },
        tx,
      );
      return token;
    });
    return raw === null ? null : this.callbackLink(raw);
  }

  /**
   * Mint an AUTO_LOGIN deep link (24 h, single-use) for Phase 7 nudges. Unlike
   * LOGIN resends (US-02), prior tokens are NOT invalidated: each AUTO_LOGIN link
   * lives its full 24 h TTL so an unclicked 13:00 nudge still works after the
   * 20:00 one is minted (D6/rules-10 #5). Per-day volume is capped by
   * reminderCapPerDay, not by invalidation. Runs under the per-email advisory
   * lock (D16) so concurrent mints serialize cleanly.
   */
  async mintAutoLoginLink(rawEmail: string): Promise<string> {
    const email = normalizeEmail(rawEmail);
    const now = new Date();
    const raw = await this.uow.run(async (tx) => {
      await this.repo.acquireEmailLock(email, tx);
      const token = randomToken();
      await this.repo.create(
        {
          email,
          tokenHash: sha256(token),
          purpose: MagicLinkPurpose.AUTO_LOGIN,
          expiresAt: new Date(now.getTime() + AUTO_LOGIN_TTL_MS),
        },
        tx,
      );
      return token;
    });
    return this.callbackLink(raw);
  }

  /** Verify + consume a raw token. Null for missing/expired/used/invalidated. */
  consume(rawToken: string): Promise<ConsumedToken | null> {
    return this.repo.consume(sha256(rawToken), new Date());
  }

  private callbackLink(rawToken: string): string {
    return `${this.config.get('APP_URL')}/auth/callback?token=${rawToken}`;
  }
}
