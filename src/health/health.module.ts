import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { LlmHealthIndicator } from './llm.health-indicator';
import { PrismaHealthIndicator } from './prisma.health-indicator';

// PrismaService (global) and AppConfigService (global) are injected without
// importing their modules here.
@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
  providers: [PrismaHealthIndicator, LlmHealthIndicator],
})
export class HealthModule {}
