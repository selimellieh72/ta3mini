import { Body, Controller, Delete, HttpStatus, Param, Post, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import {
  CreateMealDto,
  DeleteMealResponseDto,
  MealResponseDto,
  RelogMealDto,
} from './dto/create-meal.dto';
import { MealsService } from './meals.service';

@ApiTags('meals')
@ApiBearerAuth()
@Controller('meals')
export class MealsController {
  constructor(private readonly meals: MealsService) {}

  @Post()
  @ApiOperation({
    summary: 'Confirm & persist a meal; idempotent per clientRequestId (US-05, D9).',
  })
  @ApiCreatedResponse({
    type: MealResponseDto,
    description: 'Meal logged (201); replay returns it 200.',
  })
  async create(
    @CurrentUser() principal: AuthUser,
    @Body() dto: CreateMealDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MealResponseDto> {
    const result = await this.meals.logMeal(principal.userId, dto);
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return MealResponseDto.from(result);
  }

  @Post(':id/relog')
  @ApiOperation({ summary: 'Copy a past meal to today, macros verbatim (US-11, D18).' })
  @ApiCreatedResponse({
    type: MealResponseDto,
    description: 'Meal relogged (201); replay returns it 200.',
  })
  @ApiNotFoundResponse({
    description: 'meal_not_found — absent or not owned (rules/20: 404, not 403).',
  })
  async relog(
    @CurrentUser() principal: AuthUser,
    @Param('id') id: string,
    @Body() dto: RelogMealDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MealResponseDto> {
    const result = await this.meals.relogMeal(principal.userId, id, dto);
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return MealResponseDto.from(result);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft-delete a mislogged meal; granted XP stays (US-10, D17).' })
  @ApiOkResponse({ type: DeleteMealResponseDto })
  @ApiNotFoundResponse({ description: 'meal_not_found — absent, not owned, or already deleted.' })
  delete(
    @CurrentUser() principal: AuthUser,
    @Param('id') id: string,
  ): Promise<DeleteMealResponseDto> {
    return this.meals.deleteMeal(principal.userId, id);
  }
}
