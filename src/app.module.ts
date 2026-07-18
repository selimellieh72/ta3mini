import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { ConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';

// Phase 0 + Phase 1 wiring: config, prisma, health, mail + magic-link auth +
// users. The JWT guard is global; routes opt out with @Public() (rules/20).
@Module({
  imports: [ConfigModule, PrismaModule, HealthModule, AuthModule, UsersModule],
  providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }],
})
export class AppModule {}
