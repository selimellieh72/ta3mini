import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import {
  BudgetResponseDto,
  OnboardingDto,
  ProfileResponseDto,
  UpdateProfileDto,
} from './dto/onboarding.dto';
import { ProfileService } from './profile.service';

@ApiTags('profile')
@ApiBearerAuth()
@Controller()
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Post('onboarding')
  @ApiOperation({
    summary: "Onboarding quiz → compute budget → snapshot today's Day (US-03).",
  })
  @ApiCreatedResponse({ type: BudgetResponseDto })
  onboard(
    @CurrentUser() principal: AuthUser,
    @Body() dto: OnboardingDto,
  ): Promise<BudgetResponseDto> {
    return this.profile.onboard(principal.userId, dto);
  }

  @Get('profile')
  @ApiOperation({ summary: 'Current onboarding answers (US-04).' })
  @ApiOkResponse({ type: ProfileResponseDto })
  @ApiNotFoundResponse({ description: 'profile_not_found — the user never onboarded.' })
  getProfile(@CurrentUser() principal: AuthUser): Promise<ProfileResponseDto> {
    return this.profile.getProfile(principal.userId);
  }

  @Patch('profile')
  @ApiOperation({ summary: "Edit answers → recompute today's budget in-session (US-04)." })
  @ApiOkResponse({ type: BudgetResponseDto })
  @ApiNotFoundResponse({ description: 'profile_not_found — the user never onboarded.' })
  updateProfile(
    @CurrentUser() principal: AuthUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<BudgetResponseDto> {
    return this.profile.updateProfile(principal.userId, dto);
  }
}
