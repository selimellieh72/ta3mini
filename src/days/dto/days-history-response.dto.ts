import { ApiProperty } from '@nestjs/swagger';
import { Meal, MealSource } from '@prisma/client';

// A single live (non-deleted) meal within a past day (US-11 relog): the identity
// + macros the SPA needs to render it and offer "log again". loggedAt is an ISO
// string on the wire.
export class DayMealDto {
  @ApiProperty({ example: 'clxmeal01' })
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

  static from(meal: Meal): DayMealDto {
    return {
      id: meal.id,
      name: meal.name,
      kcal: meal.kcal,
      proteinG: meal.proteinG,
      carbG: meal.carbG,
      fatG: meal.fatG,
      source: meal.source,
      loggedAt: meal.loggedAt.toISOString(),
    };
  }
}

// One past day in the GET /days history (US-12): its frozen budget snapshot (the
// targets that APPLIED that day, immutable — rules/10 #2) plus what was actually
// consumed, aggregated from that day's live meals (deletedAt: null, rules/10 #11),
// and those live meals themselves so the SPA can relog any of them (US-11).
export class DayHistoryItemDto {
  @ApiProperty({ example: '2026-07-18' })
  localDate!: string;

  @ApiProperty({ example: 2100 })
  budgetKcal!: number;

  @ApiProperty({ example: 150 })
  proteinTargetG!: number;

  @ApiProperty({ example: 210 })
  carbTargetG!: number;

  @ApiProperty({ example: 70 })
  fatTargetG!: number;

  @ApiProperty({ example: 1450 })
  consumedKcal!: number;

  @ApiProperty({ example: 88 })
  consumedProteinG!: number;

  @ApiProperty({ example: 160 })
  consumedCarbG!: number;

  @ApiProperty({ example: 45 })
  consumedFatG!: number;

  @ApiProperty({ example: 3, description: 'Live (non-deleted) meals logged that day.' })
  mealCount!: number;

  @ApiProperty({
    type: [DayMealDto],
    description: "That day's live meals, oldest first — each relog-able (US-11).",
  })
  meals!: DayMealDto[];
}

// GET /days response: a newest-first page plus the cursor for the next page.
export class DaysHistoryResponseDto {
  @ApiProperty({ type: [DayHistoryItemDto], description: 'Newest-first page of past days.' })
  days!: DayHistoryItemDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    example: '2026-07-01',
    description:
      "Cursor for the next page (last item's localDate); null when this page is the last.",
  })
  nextBefore!: string | null;
}
