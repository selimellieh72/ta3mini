import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Meal, MealSource } from '@prisma/client';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { Ring, RingStatus } from '../../common/utils/ring';
import { MealWriteResult } from '../meals.service';

// The client may declare a meal as coming from an LLM proposal or typed in by
// hand. SEED/RELOG are assigned server-side, never accepted from the client.
const CLIENT_MEAL_SOURCES = [MealSource.LLM, MealSource.MANUAL] as const;
type ClientMealSource = (typeof CLIENT_MEAL_SOURCES)[number];

// POST /meals body: confirm & persist a proposed/manual meal. Idempotent per
// clientRequestId (D9). Seed re-match runs at save (D10), overriding macros.
export class CreateMealDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Client-generated UUID; a retried confirm returns the same meal (D9).',
  })
  @IsUUID()
  clientRequestId!: string;

  @ApiProperty({ example: 'Shawarma sandwich' })
  @IsString()
  name!: string;

  @ApiProperty({ example: 610, minimum: 0 })
  @IsInt()
  @Min(0)
  kcal!: number;

  @ApiProperty({ example: 28, minimum: 0 })
  @IsNumber()
  @Min(0)
  proteinG!: number;

  @ApiProperty({ example: 52, minimum: 0 })
  @IsNumber()
  @Min(0)
  carbG!: number;

  @ApiProperty({ example: 30, minimum: 0 })
  @IsNumber()
  @Min(0)
  fatG!: number;

  @ApiPropertyOptional({
    enum: CLIENT_MEAL_SOURCES,
    default: MealSource.MANUAL,
    description: 'Origin of the numbers; ignored when the name matches a seed food.',
  })
  @IsOptional()
  @IsIn(CLIENT_MEAL_SOURCES)
  source?: ClientMealSource;
}

// POST /meals/:id/relog body: copy a past meal to today, macros verbatim (D18).
export class RelogMealDto {
  @ApiProperty({ format: 'uuid', description: 'Client-generated UUID for idempotent relog (D9).' })
  @IsUUID()
  clientRequestId!: string;
}

// Today's ring as returned after a meal write (fresh numbers, US-09).
export class RingDto {
  @ApiProperty({ example: 2100 })
  budgetKcal!: number;

  @ApiProperty({ example: 1450 })
  consumedKcal!: number;

  @ApiProperty({ example: 650 })
  remainingKcal!: number;

  @ApiProperty({ enum: ['green', 'yellow', 'over'], example: 'green' })
  status!: RingStatus;

  @ApiProperty({ example: 0, description: 'kcal over budget, else 0.' })
  overBy!: number;

  static from(ring: Ring): RingDto {
    return {
      budgetKcal: ring.budgetKcal,
      consumedKcal: ring.consumedKcal,
      remainingKcal: ring.remainingKcal,
      status: ring.status,
      overBy: ring.overBy,
    };
  }
}

// The persisted meal as echoed back to the client.
export class MealDto {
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

  @ApiProperty({ nullable: true, example: 'clxseed01' })
  seedFoodId!: string | null;

  @ApiProperty({ format: 'date-time' })
  loggedAt!: string;

  static from(meal: Meal): MealDto {
    return {
      id: meal.id,
      name: meal.name,
      kcal: meal.kcal,
      proteinG: meal.proteinG,
      carbG: meal.carbG,
      fatG: meal.fatG,
      source: meal.source,
      seedFoodId: meal.seedFoodId,
      loggedAt: meal.loggedAt.toISOString(),
    };
  }
}

// POST /meals and POST /meals/:id/relog response: the meal, XP just granted, and
// today's fresh ring.
export class MealResponseDto {
  @ApiProperty({ type: MealDto })
  meal!: MealDto;

  @ApiProperty({
    example: 10,
    description: 'XP granted by this write (0 on an idempotent replay).',
  })
  xpGranted!: number;

  @ApiProperty({ type: RingDto })
  today!: RingDto;

  static from(result: MealWriteResult): MealResponseDto {
    return {
      meal: MealDto.from(result.meal),
      xpGranted: result.xpGranted,
      today: RingDto.from(result.today),
    };
  }
}

// DELETE /meals/:id response (soft delete; XP stays, D17).
export class DeleteMealResponseDto {
  @ApiProperty({ example: true })
  deleted!: true;
}
