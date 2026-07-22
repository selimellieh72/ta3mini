import { Module } from '@nestjs/common';
import { DaysModule } from '../days/days.module';
import { GamificationModule } from '../gamification/gamification.module';
import { MealsController } from './meals.controller';
import { MealsRepository } from './meals.repository';
import { MealsService } from './meals.service';
import { SeedFoodsRepository } from './seed-foods.repository';
import { SeedFoodsService } from './seed-foods.service';

// Meal writes, re-log, seed-food lookup (rules/00). Imports days (Day snapshot)
// and gamification (XP + quests in the meal transaction, D9) — both allowed
// edges. Exports MealsService so home reads a day's meals for its composite, and
// SeedFoodsService so chat applies seed precedence to log_meal proposals (D10).
@Module({
  imports: [DaysModule, GamificationModule],
  controllers: [MealsController],
  providers: [MealsService, MealsRepository, SeedFoodsService, SeedFoodsRepository],
  exports: [MealsService, SeedFoodsService],
})
export class MealsModule {}
