import { ApiProperty } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { UsersService } from '../users.service';

// The `GET /me` / `PATCH /me` payload: the current user plus a derived
// `onboarded` flag (US-01).
export class MeResponseDto {
  @ApiProperty({ example: 'clx123abc' })
  id!: string;

  @ApiProperty({ example: 'user@example.com' })
  email!: string;

  @ApiProperty({ example: 'Asia/Beirut' })
  timezone!: string;

  @ApiProperty({ example: 1240 })
  xpTotal!: number;

  @ApiProperty({ example: false, description: 'True once onboarding is complete.' })
  onboarded!: boolean;

  static from(user: User): MeResponseDto {
    return {
      id: user.id,
      email: user.email,
      timezone: user.timezone,
      xpTotal: user.xpTotal,
      onboarded: UsersService.isOnboarded(user),
    };
  }
}
