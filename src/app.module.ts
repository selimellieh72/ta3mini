import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { ActivityInterceptor } from './common/interceptors/activity.interceptor';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { ConfigModule } from './config/config.module';
import { GamificationModule } from './gamification/gamification.module';
import { HealthModule } from './health/health.module';
import { HomeModule } from './home/home.module';
import { MealsModule } from './meals/meals.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfileModule } from './profile/profile.module';
import { UsersModule } from './users/users.module';

// Phase 0-3 wiring: config, prisma, health, mail + magic-link auth + users +
// profile onboarding + days, plus Phase 3's meals (with gamification in the same
// transaction), the GET /home composite, and the global ActivityInterceptor. The
// JWT guard is global; routes opt out with @Public() (rules/20).
@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    ProfileModule,
    GamificationModule,
    MealsModule,
    HomeModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_INTERCEPTOR, useClass: ActivityInterceptor },
  ],
})
export class AppModule {}
