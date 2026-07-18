import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { ConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfileModule } from './profile/profile.module';
import { UsersModule } from './users/users.module';

// Phase 0-2 wiring: config, prisma, health, mail + magic-link auth + users +
// profile onboarding (which pulls in days for Day snapshots). The JWT guard is
// global; routes opt out with @Public() (rules/20).
@Module({
  imports: [ConfigModule, PrismaModule, HealthModule, AuthModule, UsersModule, ProfileModule],
  providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }],
})
export class AppModule {}
