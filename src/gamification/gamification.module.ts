import { Module } from '@nestjs/common';
import { GamificationRepository } from './gamification.repository';
import { GamificationService } from './gamification.service';

// XP events + daily quests (rules/00). Imports no feature modules. Exports
// GamificationService so meals can grant XP in its meal-write transaction (D9)
// and home can read today's XP/quest state for the composite payload.
@Module({
  providers: [GamificationService, GamificationRepository],
  exports: [GamificationService],
})
export class GamificationModule {}
