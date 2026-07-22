import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

// GET /days query (US-12): cursor-paginate history newest-first. `before` is an
// exclusive localDate cursor ('YYYY-MM-DD') — omit it for the first page. The
// global ValidationPipe runs transform but not implicit conversion, so `limit`
// carries an explicit @Type coercion (query strings arrive as strings).
export class QueryDaysDto {
  @ApiPropertyOptional({
    example: '2026-07-19',
    description: 'Exclusive cursor: return days strictly before this localDate. Omit for page 1.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'before must be a YYYY-MM-DD date' })
  before?: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 30,
    default: 30,
    description: 'Page size, capped at 30 (rules/20).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  limit: number = 30;
}
