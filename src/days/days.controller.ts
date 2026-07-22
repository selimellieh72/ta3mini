import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { DaysService } from './days.service';
import { DaysHistoryResponseDto } from './dto/days-history-response.dto';
import { QueryDaysDto } from './dto/query-days.dto';

@ApiTags('days')
@ApiBearerAuth()
@Controller('days')
export class DaysController {
  constructor(private readonly days: DaysService) {}

  @Get()
  @ApiOperation({
    summary: 'Paginated day history, newest first; each day carries its frozen budget (US-12).',
  })
  @ApiOkResponse({ type: DaysHistoryResponseDto })
  getHistory(
    @CurrentUser() principal: AuthUser,
    @Query() query: QueryDaysDto,
  ): Promise<DaysHistoryResponseDto> {
    return this.days.getHistory(principal.userId, query);
  }
}
