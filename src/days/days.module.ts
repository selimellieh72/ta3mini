import { Module } from '@nestjs/common';
import { DaysController } from './days.controller';
import { DaysRepository } from './days.repository';
import { DaysService } from './days.service';

// Lazy Day snapshots + budget freeze (rules/00, D4). Exports DaysService so
// profile (US-03/04) and meals (Phase 3) can call ensureDay. Serves GET /days
// history (US-12) via its own controller. Imports no feature modules; reads
// Profile and Meal through its own repository to keep the module DAG intact.
@Module({
  controllers: [DaysController],
  providers: [DaysService, DaysRepository],
  exports: [DaysService],
})
export class DaysModule {}
