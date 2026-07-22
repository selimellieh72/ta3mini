import { Module } from '@nestjs/common';
import { DaysModule } from '../days/days.module';
import { GamificationModule } from '../gamification/gamification.module';
import { LlmModule } from '../llm/llm.module';
import { MealsModule } from '../meals/meals.module';
import { ChatController } from './chat.controller';
import { ChatRepository } from './chat.repository';
import { ChatService } from './chat.service';

// Chat: thread + LLM orchestration, seed precedence, clarify-once (rules/00,
// rules/30). Imports the LLM seam plus meals (SeedFoodsService + today's meals
// for the budget line), days (ensureDay), and gamification (chat-activity XP) —
// all allowed edges. Exports ChatService so home can read today's thread.
@Module({
  imports: [LlmModule, MealsModule, DaysModule, GamificationModule],
  controllers: [ChatController],
  providers: [ChatService, ChatRepository],
  exports: [ChatService],
})
export class ChatModule {}
