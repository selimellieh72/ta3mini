import { ApiProperty } from '@nestjs/swagger';
import { IsEmail } from 'class-validator';

export class RequestMagicLinkDto {
  @ApiProperty({ example: 'user@example.com', description: 'Email to send the sign-in link to.' })
  @IsEmail()
  email!: string;
}
