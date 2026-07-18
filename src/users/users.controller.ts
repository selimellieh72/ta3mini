import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { MeResponseDto } from './dto/me-response.dto';
import { UpdateMeDto } from './dto/update-me.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Current user + onboarding status (US-01).' })
  @ApiOkResponse({ type: MeResponseDto })
  async getMe(@CurrentUser() principal: AuthUser): Promise<MeResponseDto> {
    const user = await this.users.getById(principal.userId);
    return MeResponseDto.from(user);
  }

  @Patch()
  @ApiOperation({ summary: 'Update the current user timezone (IANA identifier).' })
  @ApiOkResponse({ type: MeResponseDto })
  async updateMe(
    @CurrentUser() principal: AuthUser,
    @Body() dto: UpdateMeDto,
  ): Promise<MeResponseDto> {
    const user = await this.users.updateTimezone(principal.userId, dto.timezone);
    return MeResponseDto.from(user);
  }
}
