import { Injectable, NotFoundException } from '@nestjs/common';
import { Profile } from '@prisma/client';
import { DaysService } from '../days/days.service';
import {
  BudgetResponseDto,
  OnboardingDto,
  ProfileResponseDto,
  UpdateProfileDto,
} from './dto/onboarding.dto';
import { ProfileRepository, ProfileWriteData } from './profile.repository';

// Onboarding + settings edits (US-03, US-04). Owns no raw Prisma calls
// (rules/00); delegates the Day snapshot + budget math to DaysService so the
// budget formula lives in exactly one place (profile → days is the only edge).
@Injectable()
export class ProfileService {
  constructor(
    private readonly repo: ProfileRepository,
    private readonly days: DaysService,
  ) {}

  /**
   * US-03: persist the quiz answers, flag the user onboarded, then eagerly
   * snapshot today's Day so the ring appears the moment onboarding finishes
   * (AC2/3). Returns today's budget.
   */
  async onboard(userId: string, dto: OnboardingDto): Promise<BudgetResponseDto> {
    await this.repo.upsert(userId, toWriteData(dto));
    await this.repo.markOnboarded(userId, new Date());
    const timezone = await this.requireTimezone(userId);
    const day = await this.days.ensureDay(userId, timezone);
    return BudgetResponseDto.fromDay(day);
  }

  /** US-04: the current answers, or 404 `profile_not_found` if never onboarded. */
  async getProfile(userId: string): Promise<ProfileResponseDto> {
    const profile = await this.repo.find(userId);
    if (!profile) {
      throw new NotFoundException({ error: 'profile_not_found' });
    }
    return ProfileResponseDto.from(profile);
  }

  /**
   * US-04: merge the partial edit onto the stored answers, then recompute
   * today's budget in-session (past days stay immutable). 404 if never
   * onboarded.
   */
  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<BudgetResponseDto> {
    const existing = await this.repo.find(userId);
    if (!existing) {
      throw new NotFoundException({ error: 'profile_not_found' });
    }
    await this.repo.upsert(userId, mergeWriteData(existing, dto));
    const timezone = await this.requireTimezone(userId);
    const day = await this.days.recomputeToday(userId, timezone);
    return BudgetResponseDto.fromDay(day);
  }

  private async requireTimezone(userId: string): Promise<string> {
    const timezone = await this.repo.getUserTimezone(userId);
    if (timezone === null) {
      throw new NotFoundException({ error: 'user_not_found' });
    }
    return timezone;
  }
}

function toWriteData(dto: OnboardingDto): ProfileWriteData {
  return {
    age: dto.age,
    sex: dto.sex,
    heightCm: dto.heightCm,
    weightKg: dto.weightKg,
    activity: dto.activity,
    goalPace: dto.goalPace,
  };
}

// Absent PATCH fields fall back to the stored answer, so upsert always receives
// a complete Profile.
function mergeWriteData(existing: Profile, dto: UpdateProfileDto): ProfileWriteData {
  return {
    age: dto.age ?? existing.age,
    sex: dto.sex ?? existing.sex,
    heightCm: dto.heightCm ?? existing.heightCm,
    weightKg: dto.weightKg ?? existing.weightKg,
    activity: dto.activity ?? existing.activity,
    goalPace: dto.goalPace ?? existing.goalPace,
  };
}
