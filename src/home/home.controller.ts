import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { HomeResponseDto } from './dto/home-response.dto';
import { HomeService } from './home.service';

@ApiTags('home')
@ApiBearerAuth()
@Controller('home')
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get()
  @ApiOperation({
    summary: "The SPA's single composite main-screen payload; DB-only (US-16).",
  })
  @ApiOkResponse({ type: HomeResponseDto })
  getHome(@CurrentUser() principal: AuthUser): Promise<HomeResponseDto> {
    return this.home.getHome(principal);
  }
}
