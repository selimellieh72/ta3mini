import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AppConfigService } from '../config/config.module';
import { MailModule } from '../mail/mail.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JWT_EXPIRES_IN } from './auth.constants';
import { JwtStrategy } from './jwt.strategy';
import { MagicLinkRepository } from './magic-link.repository';
import { MagicLinkService } from './magic-link.service';

// Magic links + JWT (rules/00). May import mail + users; never notifications.
@Module({
  imports: [
    UsersModule,
    MailModule,
    PassportModule,
    JwtModule.registerAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        secret: config.get('JWT_SECRET'),
        signOptions: { expiresIn: JWT_EXPIRES_IN },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, MagicLinkService, MagicLinkRepository, JwtStrategy],
  // notifications mints AUTO_LOGIN deep links for reminder nudges (Phase 7,
  // US-14). Auth never imports notifications back — the edge is one-way (rules/00).
  exports: [MagicLinkService],
})
export class AuthModule {}
