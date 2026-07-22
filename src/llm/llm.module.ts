import { Module } from '@nestjs/common';
import { LLM_CLIENT } from './llm.types';
import { OpenRouterLlmClient } from './openrouter-llm.client';

// ★ SEAM 1. Binds the LLM_CLIENT token to the production OpenRouter client and
// exports it. Only chat, suggestions, health may import this module (rules/00).
// AppConfigService is @Global, so no ConfigModule import is needed here.
@Module({
  providers: [{ provide: LLM_CLIENT, useClass: OpenRouterLlmClient }],
  exports: [LLM_CLIENT],
})
export class LlmModule {}
