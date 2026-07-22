import { Module } from '@nestjs/common';
import { DaysModule } from '../days/days.module';
import { LlmModule } from '../llm/llm.module';
import { MealsModule } from '../meals/meals.module';
import { SuggestionsController } from './suggestions.controller';
import { SuggestionsRepository } from './suggestions.repository';
import { SuggestionsService } from './suggestions.service';

// Daily suggestion card (US-08, rules/00). Imports the LLM seam plus days
// (today's frozen budget) and meals (today's meals for the remaining-kcal line) —
// all allowed edges (§3). Exports SuggestionsService so home reads the card for
// its composite. GET /suggestions/daily is one of the two LLM-dependent routes.
@Module({
  imports: [LlmModule, DaysModule, MealsModule],
  controllers: [SuggestionsController],
  providers: [SuggestionsService, SuggestionsRepository],
  exports: [SuggestionsService],
})
export class SuggestionsModule {}
