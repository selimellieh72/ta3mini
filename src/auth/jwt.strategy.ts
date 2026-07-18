import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { AppConfigService } from '../config/config.module';
import { UsersService } from '../users/users.service';
import { SESSION_COOKIE } from './auth.constants';

// The JWT carries only `sub` (the userId, D6). validate() resolves the live
// user so the principal always reflects current email + existence.
export interface JwtPayload {
  sub: string;
}

interface CookieCarrier {
  cookies?: Record<string, string | undefined>;
}

/** Reads the session JWT from the httpOnly cookie; used before the Bearer fallback. */
export function cookieExtractor(req: Request): string | null {
  const cookies = (req as CookieCarrier).cookies;
  return cookies?.[SESSION_COOKIE] ?? null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: AppConfigService,
    private readonly users: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        cookieExtractor,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.users.findById(payload.sub);
    if (user === null) {
      throw new UnauthorizedException();
    }
    return { userId: user.id, email: user.email };
  }
}
