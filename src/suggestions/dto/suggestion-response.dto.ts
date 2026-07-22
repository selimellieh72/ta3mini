import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// GET /suggestions/daily payload (US-08): a friendly card + an optional specific
// dish. Same shape as the dailySuggestion field of GET /home.

export class SuggestionMealDto {
  @ApiProperty({ example: 'Grilled chicken with fattoush' })
  name!: string;

  @ApiProperty({ example: 520 })
  kcal!: number;
}

export class DailySuggestionDto {
  @ApiProperty({ example: 'You have room for a light dinner — here’s an idea:' })
  text!: string;

  @ApiPropertyOptional({
    type: SuggestionMealDto,
    description: 'Present only when the card names a specific dish.',
  })
  meal?: SuggestionMealDto;
}
