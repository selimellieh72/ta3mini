import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ChatMessageResult, ChatService } from './chat.service';
import {
  ChatMessageDto,
  ChatMessageResponseDto,
  ChatThreadResponseDto,
} from './dto/chat-message.dto';

@ApiTags('chat')
@ApiBearerAuth()
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post('messages')
  @ApiOperation({
    summary:
      'Send text → LLM action proposal (not persisted; confirm via POST /meals). US-05/06/07/13.',
  })
  @ApiCreatedResponse({
    type: ChatMessageResponseDto,
    description: 'The resolved action + today’s thread (last ≤10).',
  })
  @ApiServiceUnavailableResponse({
    description: 'llm_unavailable (retryable) — timeout, outage, or unparseable output (D14).',
  })
  handleMessage(
    @CurrentUser() principal: AuthUser,
    @Body() dto: ChatMessageDto,
  ): Promise<ChatMessageResult> {
    return this.chat.handleMessage(principal.userId, dto.text);
  }

  @Get('thread')
  @ApiOperation({ summary: 'Today’s chat thread (last ≤10 messages). US-06.' })
  @ApiOkResponse({ type: ChatThreadResponseDto })
  async getThread(@CurrentUser() principal: AuthUser): Promise<ChatThreadResponseDto> {
    const thread = await this.chat.getTodayThread(principal.userId);
    return { thread };
  }
}
