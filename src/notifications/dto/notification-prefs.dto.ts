import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationPref } from '@prisma/client';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

// PATCH /notifications/prefs body: a partial update of the reminder + weekly
// settings (US-14). Every field is optional so a PATCH may touch just one; an
// omitted field is left as-is (Prisma skips undefined).
export class UpdateNotificationPrefsDto {
  @ApiPropertyOptional({ example: true, description: 'Master switch for daily reminder nudges.' })
  @IsOptional()
  @IsBoolean()
  reminderEnabled?: boolean;

  @ApiPropertyOptional({
    type: [Number],
    example: [13, 20],
    description: 'User-local hours (0-23) to nudge at when the user has not been active that day.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(23, { each: true })
  reminderHours?: number[];

  @ApiPropertyOptional({ example: 2, minimum: 0, description: 'Max reminders sent per day.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  reminderCapPerDay?: number;

  @ApiPropertyOptional({ example: true, description: 'Weekly recap email toggle (US-15).' })
  @IsOptional()
  @IsBoolean()
  weeklyEnabled?: boolean;
}

// GET/PATCH /notifications/prefs response: the current settings plus a derived
// `unsubscribed` flag (the raw HMAC token is never exposed).
export class NotificationPrefsResponseDto {
  @ApiProperty({ example: true })
  reminderEnabled!: boolean;

  @ApiProperty({ type: [Number], example: [13, 20] })
  reminderHours!: number[];

  @ApiProperty({ example: 2 })
  reminderCapPerDay!: number;

  @ApiProperty({ example: true })
  weeklyEnabled!: boolean;

  @ApiProperty({
    example: false,
    description: 'True once the user opted out via an email link (US-15).',
  })
  unsubscribed!: boolean;

  static from(pref: NotificationPref): NotificationPrefsResponseDto {
    return {
      reminderEnabled: pref.reminderEnabled,
      reminderHours: pref.reminderHours,
      reminderCapPerDay: pref.reminderCapPerDay,
      weeklyEnabled: pref.weeklyEnabled,
      unsubscribed: pref.unsubscribedAt !== null,
    };
  }
}
