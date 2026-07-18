import { Module } from '@nestjs/common';
import { DaysModule } from '../days/days.module';
import { ProfileController } from './profile.controller';
import { ProfileRepository } from './profile.repository';
import { ProfileService } from './profile.service';

// Onboarding + settings edits (US-03, US-04). Imports days for the lazy Day
// snapshot — profile → days is the only allowed edge (rules/00; no forwardRef).
@Module({
  imports: [DaysModule],
  controllers: [ProfileController],
  providers: [ProfileService, ProfileRepository],
})
export class ProfileModule {}
