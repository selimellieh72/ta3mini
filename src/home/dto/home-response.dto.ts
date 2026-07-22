import { ApiProperty } from '@nestjs/swagger';
import { MealSource } from '@prisma/client';
import { RingStatus } from '../../common/utils/ring';

// The GET /home composite payload (docs/ARCHITECTURE.md §5). Field names are the
// SPA contract (US-16) — keep them EXACT. DB-only, zero LLM (rules/00, rules/20).

export class HomeUserDto {
  @ApiProperty({ example: 'clx123abc' })
  id!: string;

  @ApiProperty({ example: 'user@example.com' })
  email!: string;

  @ApiProperty({ example: 'Asia/Beirut' })
  timezone!: string;

  @ApiProperty({ example: 1240 })
  xpTotal!: number;
}

export class HomeTodayDto {
  @ApiProperty({ example: '2026-07-19' })
  localDate!: string;

  @ApiProperty({ example: 2100 })
  budgetKcal!: number;

  @ApiProperty({ example: 1450 })
  consumedKcal!: number;

  @ApiProperty({ example: 650 })
  remainingKcal!: number;

  @ApiProperty({ enum: ['green', 'yellow', 'over'], example: 'green' })
  status!: RingStatus;

  @ApiProperty({ example: 0 })
  overBy!: number;
}

export class MacroDto {
  @ApiProperty({ example: 88 })
  consumed!: number;

  @ApiProperty({ example: 150 })
  target!: number;
}

export class HomeMacrosDto {
  @ApiProperty({ type: MacroDto })
  protein!: MacroDto;

  @ApiProperty({ type: MacroDto })
  carb!: MacroDto;

  @ApiProperty({ type: MacroDto })
  fat!: MacroDto;
}

export class HomeMealDto {
  @ApiProperty({ example: 'clx123abc' })
  id!: string;

  @ApiProperty({ example: 'Shawarma sandwich' })
  name!: string;

  @ApiProperty({ example: 610 })
  kcal!: number;

  @ApiProperty({ example: 28 })
  proteinG!: number;

  @ApiProperty({ example: 52 })
  carbG!: number;

  @ApiProperty({ example: 30 })
  fatG!: number;

  @ApiProperty({ enum: MealSource, example: MealSource.SEED })
  source!: MealSource;

  @ApiProperty({ format: 'date-time' })
  loggedAt!: string;
}

export class HomeQuestDto {
  @ApiProperty({ example: 'LOG_3' })
  code!: string;

  @ApiProperty({ example: 'Log 3 meals' })
  title!: string;

  @ApiProperty({ example: 2 })
  progress!: number;

  @ApiProperty({ example: 3 })
  targetCount!: number;

  @ApiProperty({ example: false })
  completed!: boolean;

  @ApiProperty({ example: 20 })
  xpReward!: number;
}

// The optional specific dish inside the daily card (name + kcal only — §5).
export class HomeSuggestionMealDto {
  @ApiProperty({ example: 'Grilled chicken breast' })
  name!: string;

  @ApiProperty({ example: 520 })
  kcal!: number;
}

export class HomeSuggestionDto {
  @ApiProperty({ example: 'Three that fit your 650 kcal left:' })
  text!: string;

  @ApiProperty({ type: HomeSuggestionMealDto, required: false })
  meal?: HomeSuggestionMealDto;
}

// A message in today's chat thread (role/content/createdAt — the last ≤10, §5).
export class HomeThreadMessageDto {
  @ApiProperty({ enum: ['USER', 'ASSISTANT'], example: 'USER' })
  role!: string;

  @ApiProperty({ example: 'What should I eat?' })
  content!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class HomeResponseDto {
  @ApiProperty({ type: HomeUserDto })
  user!: HomeUserDto;

  @ApiProperty({ type: HomeTodayDto })
  today!: HomeTodayDto;

  @ApiProperty({ type: HomeMacrosDto })
  macros!: HomeMacrosDto;

  @ApiProperty({ type: [HomeMealDto] })
  meals!: HomeMealDto[];

  @ApiProperty({ type: [HomeQuestDto] })
  quests!: HomeQuestDto[];

  @ApiProperty({
    type: HomeSuggestionDto,
    nullable: true,
    description: 'The daily card; null if the LLM was down when it regenerated (§5).',
  })
  dailySuggestion!: HomeSuggestionDto | null;

  @ApiProperty({ type: [HomeThreadMessageDto], description: 'Today’s chat thread (last ≤10).' })
  thread!: HomeThreadMessageDto[];
}
