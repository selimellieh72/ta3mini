import { Module } from '@nestjs/common';
import { DaysModule } from '../days/days.module';
import { GamificationModule } from '../gamification/gamification.module';
import { MealsModule } from '../meals/meals.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';

// The read-only fan-in hub for GET /home (rules/00). Imports days, meals,
// gamification — nothing imports home. suggestions + chat are wired in Phases
// 5/4; home does not import them yet (and must not import the LLM seam).
@Module({
  imports: [DaysModule, MealsModule, GamificationModule],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
