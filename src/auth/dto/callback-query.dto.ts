import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

// `token` is optional at the DTO layer on purpose: an absent/empty token must
// surface as 401 link_invalid (rules/20 — don't leak which failure), not a 400.
export class CallbackQueryDto {
  @ApiPropertyOptional({ description: 'The raw magic-link token from the email.' })
  @IsOptional()
  @IsString()
  token?: string;
}
