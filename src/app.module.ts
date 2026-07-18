import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';

// Phase 0 wiring only: config, prisma, health. Feature modules land in later
// phases (docs/ARCHITECTURE.md §12).
@Module({
  imports: [ConfigModule, PrismaModule, HealthModule],
})
export class AppModule {}
