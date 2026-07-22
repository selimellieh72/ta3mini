import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ChatActionType, ChatRole, Prisma } from '@prisma/client';
import { IsString, MaxLength, MinLength } from 'class-validator';

// POST /chat/messages body: the user's chat text (1..500 chars).
export class ChatMessageDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 500,
    example: 'I had a shawarma sandwich for lunch',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  text!: string;
}

// A meal / option payload inside an action (macros in grams; kcal 1..5000).
export class ChatActionMealDto {
  @ApiProperty({ example: 'Shawarma sandwich' })
  name!: string;

  @ApiProperty({ example: 610 })
  kcal!: number;

  @ApiProperty({ example: 28 })
  protein_g!: number;

  @ApiProperty({ example: 52 })
  carb_g!: number;

  @ApiProperty({ example: 30 })
  fat_g!: number;
}

// The resolved action returned to the client (discriminated on `action`). Fields
// beyond `action`/`assistant_text` are present only for the relevant action —
// documented as optional for Swagger; the runtime value is the validated protocol
// object (chat/action-protocol.ts).
export class ChatActionDto {
  @ApiProperty({
    enum: ['log_meal', 'clarify', 'suggest_options', 'off_topic'],
    example: 'log_meal',
  })
  action!: string;

  @ApiProperty({ example: 'Got it — logging your shawarma sandwich.' })
  assistant_text!: string;

  @ApiPropertyOptional({ type: ChatActionMealDto, description: 'log_meal only.' })
  meal?: ChatActionMealDto;

  @ApiPropertyOptional({ example: 'Fried kibbeh or baked?', description: 'clarify only.' })
  question?: string;

  @ApiPropertyOptional({
    type: ChatActionMealDto,
    description: 'clarify only — the best-guess fallback (D15).',
  })
  fallback_meal?: ChatActionMealDto;

  @ApiPropertyOptional({
    type: [ChatActionMealDto],
    description: 'suggest_options only — up to 3 options (US-07).',
  })
  options?: ChatActionMealDto[];
}

// A persisted thread message (GET /chat/thread + the POST response thread).
export class ChatThreadMessageDto {
  @ApiProperty({ enum: ChatRole, example: ChatRole.USER })
  role!: ChatRole;

  @ApiProperty({ example: 'I had a shawarma sandwich for lunch' })
  content!: string;

  @ApiProperty({
    enum: ChatActionType,
    nullable: true,
    example: ChatActionType.LOG_MEAL,
    description: 'Set on assistant turns; null on user turns.',
  })
  actionType!: ChatActionType | null;

  @ApiProperty({
    type: Object,
    nullable: true,
    description: 'Validated action payload (seedMatched, meal/options) on assistant turns.',
  })
  actionData!: Prisma.JsonValue;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

// POST /chat/messages response: the action proposal + today's thread (last ≤10).
export class ChatMessageResponseDto {
  @ApiProperty({ type: ChatActionDto })
  action!: ChatActionDto;

  @ApiProperty({ type: [ChatThreadMessageDto] })
  thread!: ChatThreadMessageDto[];
}

// GET /chat/thread response: today's thread (last ≤10).
export class ChatThreadResponseDto {
  @ApiProperty({ type: [ChatThreadMessageDto] })
  thread!: ChatThreadMessageDto[];
}
