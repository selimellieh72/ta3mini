import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import { AuthModule } from './auth/auth.module';
import { ChatModule } from './chat/chat.module';
import { ActivityInterceptor } from './common/interceptors/activity.interceptor';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { ConfigModule } from './config/config.module';
import { GamificationModule } from './gamification/gamification.module';
import { HealthModule } from './health/health.module';
import { HomeModule } from './home/home.module';
import { MealsModule } from './meals/meals.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfileModule } from './profile/profile.module';
import { SuggestionsModule } from './suggestions/suggestions.module';
import { UsersModule } from './users/users.module';

// Serve the built SPA same-origin in prod (D12, docs/ARCHITECTURE.md §11). The
// build lands in web/dist; mount ServeStatic only when that build exists or
// NODE_ENV=production — dev uses the Vite proxy (web/vite.config.ts) and the API
// must still boot with no web/dist. Controllers register before ServeStatic's
// SPA-fallback catch-all (Nest runs registerRouter before onModuleInit), so
// every API route keeps priority; unmatched GETs fall through to index.html for
// client-side routing. /docs stays with Swagger (excluded from the fallback).
const WEB_DIST = join(process.cwd(), 'web', 'dist');
const spaModules =
  process.env.NODE_ENV === 'production' || existsSync(join(WEB_DIST, 'index.html'))
    ? [
        ServeStaticModule.forRoot({
          rootPath: WEB_DIST,
          exclude: ['/docs', '/docs/{*path}'],
        }),
      ]
    : [];

// Phase 0-5 wiring: config, prisma, health, mail + magic-link auth + users +
// profile onboarding + days, Phase 3's meals (with gamification in the same
// transaction) + the GET /home composite, Phase 4's LLM seam + chat, and Phase
// 5's daily suggestion card. Phase 7 adds notifications (prefs + reminder/weekly
// crons) and boots @nestjs/schedule for their @Cron triggers. The JWT guard is
// global; routes opt out with @Public() (rules/20).
@Module({
  imports: [
    ...spaModules,
    ConfigModule,
    ScheduleModule.forRoot(),
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    ProfileModule,
    GamificationModule,
    MealsModule,
    ChatModule,
    SuggestionsModule,
    HomeModule,
    NotificationsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_INTERCEPTOR, useClass: ActivityInterceptor },
  ],
})
export class AppModule {}
