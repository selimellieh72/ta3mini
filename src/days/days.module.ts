import { Module } from '@nestjs/common';
import { DaysRepository } from './days.repository';
import { DaysService } from './days.service';

// Lazy Day snapshots + budget freeze (rules/00, D4). Exports DaysService so
// profile (US-03/04) and, later, meals (Phase 3) can call ensureDay. No
// controller yet — GET /days history is Phase 6. Imports no feature modules;
// reads Profile through its own repository to keep the module DAG intact.
@Module({
  providers: [DaysService, DaysRepository],
  exports: [DaysService],
})
export class DaysModule {}
