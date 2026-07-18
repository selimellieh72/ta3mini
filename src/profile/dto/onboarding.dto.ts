import { ApiProperty, PartialType } from '@nestjs/swagger';
import { ActivityLevel, Day, GoalPace, Profile, Sex } from '@prisma/client';
import { IsEnum, IsInt, IsNumber, Max, Min } from 'class-validator';

// POST /onboarding body: the quiz answers that feed the Mifflin-St Jeor budget
// (US-03). Ranges are validated by the global ValidationPipe (rules/20).
export class OnboardingDto {
  @ApiProperty({ minimum: 13, maximum: 100, example: 28, description: 'Age in whole years.' })
  @IsInt()
  @Min(13)
  @Max(100)
  age!: number;

  @ApiProperty({ enum: Sex, example: Sex.MALE })
  @IsEnum(Sex)
  sex!: Sex;

  @ApiProperty({ minimum: 100, maximum: 250, example: 175, description: 'Height in centimetres.' })
  @IsNumber()
  @Min(100)
  @Max(250)
  heightCm!: number;

  @ApiProperty({ minimum: 30, maximum: 300, example: 72, description: 'Weight in kilograms.' })
  @IsNumber()
  @Min(30)
  @Max(300)
  weightKg!: number;

  @ApiProperty({ enum: ActivityLevel, example: ActivityLevel.MODERATE })
  @IsEnum(ActivityLevel)
  activity!: ActivityLevel;

  @ApiProperty({ enum: GoalPace, example: GoalPace.MILD })
  @IsEnum(GoalPace)
  goalPace!: GoalPace;
}

// PATCH /profile body: every field optional; the same ranges apply when present
// (US-04). PartialType keeps the validators but skips absent fields.
export class UpdateProfileDto extends PartialType(OnboardingDto) {}

// POST /onboarding and PATCH /profile response: today's frozen budget snapshot.
export class BudgetResponseDto {
  @ApiProperty({ example: 2100 })
  budgetKcal!: number;

  @ApiProperty({ example: 150 })
  proteinTargetG!: number;

  @ApiProperty({ example: 210 })
  carbTargetG!: number;

  @ApiProperty({ example: 70 })
  fatTargetG!: number;

  @ApiProperty({
    example: '2026-07-19',
    description: "Local calendar date the budget applies to ('YYYY-MM-DD').",
  })
  localDate!: string;

  static fromDay(day: Day): BudgetResponseDto {
    return {
      budgetKcal: day.budgetKcal,
      proteinTargetG: day.proteinTargetG,
      carbTargetG: day.carbTargetG,
      fatTargetG: day.fatTargetG,
      localDate: day.localDate,
    };
  }
}

// GET /profile response: the user's current onboarding answers (US-04).
export class ProfileResponseDto {
  @ApiProperty({ example: 28 })
  age!: number;

  @ApiProperty({ enum: Sex, example: Sex.MALE })
  sex!: Sex;

  @ApiProperty({ example: 175 })
  heightCm!: number;

  @ApiProperty({ example: 72 })
  weightKg!: number;

  @ApiProperty({ enum: ActivityLevel, example: ActivityLevel.MODERATE })
  activity!: ActivityLevel;

  @ApiProperty({ enum: GoalPace, example: GoalPace.MILD })
  goalPace!: GoalPace;

  static from(profile: Profile): ProfileResponseDto {
    return {
      age: profile.age,
      sex: profile.sex,
      heightCm: profile.heightCm,
      weightKg: profile.weightKg,
      activity: profile.activity,
      goalPace: profile.goalPace,
    };
  }
}
