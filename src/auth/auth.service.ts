import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { MagicLinkPurpose } from '@prisma/client';
import { CookieOptions, Response } from 'express';
import { MailService } from '../mail/mail.service';
import { AppConfigService } from '../config/config.module';
import { UsersService } from '../users/users.service';
import { SESSION_COOKIE, SESSION_TTL_MS } from './auth.constants';
import { MagicLinkInvalidException } from './magic-link-invalid.exception';
import { MagicLinkService } from './magic-link.service';
import { normalizeEmail } from './normalize-email';

// Orchestrates the auth flows: magic-link request (issue + mail), callback
// (consume + upsert + session cookie + redirect), and logout.
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly isProduction: boolean;

  constructor(
    private readonly magicLink: MagicLinkService,
    private readonly users: UsersService,
    private readonly mail: MailService,
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
  ) {
    this.isProduction = this.config.get('NODE_ENV') === 'production';
  }

  /**
   * Request/resend a sign-in link. Always resolves — the controller returns
   * `{ sent: true }` regardless (no user enumeration, rules/20). A rate-limited
   * re-request skips silently; an SMTP failure is logged, never surfaced.
   */
  async requestMagicLink(rawEmail: string): Promise<void> {
    const email = normalizeEmail(rawEmail);
    const link = await this.magicLink.issueLoginLink(email);
    if (link === null) {
      return;
    }
    try {
      await this.mail.sendMagicLink(email, link);
    } catch (error) {
      this.logger.error(
        `Failed to send magic link to ${email}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Consume a callback token, upsert the user, set the session cookie, and
   * redirect to the SPA. AUTO_LOGIN lands on chat (US-14). Throws
   * MagicLinkInvalidException (401 link_invalid) when the token is invalid.
   */
  async completeCallback(rawToken: string, res: Response): Promise<void> {
    const consumed = await this.magicLink.consume(rawToken);
    if (consumed === null) {
      throw new MagicLinkInvalidException();
    }
    const user = await this.users.upsertByEmail(consumed.email);
    await this.setSessionCookie(res, user.id);
    res.redirect(302, this.landingUrl(consumed.purpose));
  }

  /** Clear the session cookie. */
  logout(res: Response): void {
    res.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }

  private async setSessionCookie(res: Response, userId: string): Promise<void> {
    const token = await this.jwt.signAsync({ sub: userId });
    res.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(), maxAge: SESSION_TTL_MS });
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.isProduction,
      path: '/',
    };
  }

  private landingUrl(purpose: MagicLinkPurpose): string {
    const appUrl = this.config.get('APP_URL');
    return purpose === MagicLinkPurpose.AUTO_LOGIN ? `${appUrl}?landing=chat` : appUrl;
  }
}
