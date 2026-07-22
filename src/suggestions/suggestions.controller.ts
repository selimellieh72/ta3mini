import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { DailySuggestionDto } from './dto/suggestion-response.dto';
import { SuggestionsService } from './suggestions.service';

@ApiTags('suggestions')
@ApiBearerAuth()
@Controller('suggestions')
export class SuggestionsController {
  constructor(private readonly suggestions: SuggestionsService) {}

  @Get('daily')
  @ApiOperation({
    summary:
      'Daily suggestion card, cached per local day (US-08). Regenerates lazily on a cache miss.',
  })
  @ApiOkResponse({ type: DailySuggestionDto })
  @ApiServiceUnavailableResponse({
    description:
      'llm_unavailable (retryable) — a cache miss while the LLM is down (D14). A cached card still serves with the LLM dead.',
  })
  getDaily(@CurrentUser() principal: AuthUser): Promise<DailySuggestionDto> {
    return this.suggestions.getDailyCard(principal.userId);
  }
}
