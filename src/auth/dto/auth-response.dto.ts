import { ApiProperty } from '@nestjs/swagger';

export class MagicLinkResponseDto {
  @ApiProperty({
    example: true,
    description: 'Always true — never reveals whether the user exists.',
  })
  sent!: boolean;
}

export class LogoutResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;
}
