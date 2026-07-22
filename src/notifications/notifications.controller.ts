import { Body, Controller, Get, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import {
  NotificationPrefsResponseDto,
  UpdateNotificationPrefsDto,
} from './dto/notification-prefs.dto';
import { UnsubscribeQueryDto, UnsubscribeResponseDto } from './dto/unsubscribe.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('prefs')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current reminder + weekly settings (US-14/15).' })
  @ApiOkResponse({ type: NotificationPrefsResponseDto })
  async getPrefs(@CurrentUser() principal: AuthUser): Promise<NotificationPrefsResponseDto> {
    const pref = await this.notifications.getPrefs(principal.userId);
    return NotificationPrefsResponseDto.from(pref);
  }

  @Patch('prefs')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update reminder hours, cap, and the reminder/weekly toggles (US-14).' })
  @ApiOkResponse({ type: NotificationPrefsResponseDto })
  async updatePrefs(
    @CurrentUser() principal: AuthUser,
    @Body() dto: UpdateNotificationPrefsDto,
  ): Promise<NotificationPrefsResponseDto> {
    const pref = await this.notifications.updatePrefs(principal.userId, dto);
    return NotificationPrefsResponseDto.from(pref);
  }

  @Get('unsubscribe')
  @Public()
  @ApiOperation({
    summary: 'Persist opt-out for a stable unsubscribe token (US-15). Idempotent.',
  })
  @ApiOkResponse({ type: UnsubscribeResponseDto })
  @ApiNotFoundResponse({
    description: "not_found — unknown token (rules/20: don't confirm existence).",
  })
  async unsubscribe(@Query() query: UnsubscribeQueryDto): Promise<UnsubscribeResponseDto> {
    await this.notifications.unsubscribe(query.token);
    return {
      unsubscribed: true,
      message: 'You have been unsubscribed. You can re-enable emails anytime in the app.',
    };
  }
}
