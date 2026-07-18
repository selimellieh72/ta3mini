import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { CallbackQueryDto } from './dto/callback-query.dto';
import { LogoutResponseDto, MagicLinkResponseDto } from './dto/auth-response.dto';
import { RequestMagicLinkDto } from './dto/request-magic-link.dto';
import { MagicLinkInvalidException } from './magic-link-invalid.exception';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('magic-link')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request or resend a sign-in link (US-01/02). Always 200 — no user enumeration.',
  })
  @ApiOkResponse({ type: MagicLinkResponseDto })
  async requestMagicLink(@Body() dto: RequestMagicLinkDto): Promise<MagicLinkResponseDto> {
    await this.auth.requestMagicLink(dto.email);
    return { sent: true };
  }

  @Get('callback')
  @Public()
  @ApiOperation({
    summary: 'Verify a single-use link, set the session cookie, redirect to the SPA (US-01/02/14).',
  })
  @ApiResponse({
    status: HttpStatus.FOUND,
    description: 'Redirect to APP_URL with the session cookie set.',
  })
  @ApiUnauthorizedResponse({
    description: 'link_invalid — missing, expired, used, or invalidated.',
  })
  async callback(@Query() query: CallbackQueryDto, @Res() res: Response): Promise<void> {
    if (query.token === undefined || query.token === '') {
      throw new MagicLinkInvalidException();
    }
    await this.auth.completeCallback(query.token, res);
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear the session cookie.' })
  @ApiOkResponse({ type: LogoutResponseDto })
  logout(@Res({ passthrough: true }) res: Response): LogoutResponseDto {
    this.auth.logout(res);
    return { success: true };
  }
}
