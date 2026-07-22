import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

// GET /notifications/unsubscribe?token= query: the stable HMAC token from an
// email link (US-15). Public route, so the token is the only credential.
export class UnsubscribeQueryDto {
  @ApiProperty({ description: 'Stable unsubscribe token embedded in reminder/weekly emails.' })
  @IsString()
  @IsNotEmpty()
  token!: string;
}

// A simple confirmation body for the opt-out click (idempotent).
export class UnsubscribeResponseDto {
  @ApiProperty({ example: true })
  unsubscribed!: true;

  @ApiProperty({
    example: 'You have been unsubscribed. You can re-enable emails anytime in the app.',
  })
  message!: string;
}
