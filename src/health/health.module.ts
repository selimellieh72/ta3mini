import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { LlmModule } from '../llm/llm.module';
import { HealthController } from './health.controller';
import { LlmHealthIndicator } from './llm.health-indicator';
import { PrismaHealthIndicator } from './prisma.health-indicator';

// PrismaService (global) is injected without importing its module here. Imports
// LlmModule so the LLM indicator can ping the model through the seam (rules/00).
@Module({
  imports: [TerminusModule, LlmModule],
  controllers: [HealthController],
  providers: [PrismaHealthIndicator, LlmHealthIndicator],
})
export class HealthModule {}
