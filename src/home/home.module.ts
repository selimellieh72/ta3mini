import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { DaysModule } from '../days/days.module';
import { GamificationModule } from '../gamification/gamification.module';
import { MealsModule } from '../meals/meals.module';
import { SuggestionsModule } from '../suggestions/suggestions.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';

// The read-only fan-in hub for GET /home (rules/00). Imports days, meals,
// gamification, chat (today's thread), and suggestions (the daily card) —
// nothing imports home. home reads the thread and card through their services; it
// never imports the LLM seam itself, so a down model surfaces to home only as the
// suggestion service's 503 (swallowed to null, §5).
@Module({
  imports: [DaysModule, MealsModule, GamificationModule, ChatModule, SuggestionsModule],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
