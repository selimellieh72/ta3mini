import { Injectable } from '@nestjs/common';
import { ChatActionType, ChatMessage, ChatRole, ChatThread, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TxClient } from '../prisma/unit-of-work';

// The only class touching Prisma for the chat module (rules/00, D21). Queries
// only; the two-transaction turn + advisory lock are orchestrated by ChatService.
@Injectable()
export class ChatRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Per-thread Postgres advisory xact lock (D16, rules/10 #12). MUST run inside a
   * transaction — the lock releases on commit/rollback. Serializes concurrent
   * sends so two racing turns can't both pass the clarify-once check. Mirrors the
   * magic-link per-email lock.
   */
  async acquireThreadLock(tx: TxClient, threadId: string): Promise<void> {
    // ::text casts the function's `void` result to a Prisma-deserializable type.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${threadId}))::text`;
  }

  /**
   * Today's thread (per userId, localDate — never yesterday's, rules/10 #8).
   * Conflict-safe insert, mirroring DaysRepository.createDayIfAbsent (D4):
   * `createMany({ skipDuplicates: true })` compiles to `INSERT .. ON CONFLICT DO
   * NOTHING`, so a concurrent first-send racing the `(userId, localDate)` unique
   * never raises P2002 — which, inside chat's tx1, would abort the whole
   * transaction (Postgres 25P02) and 500 the turn. Then read back the winning row
   * (ours or the racer's); it always exists post-insert.
   */
  async getOrCreateThread(userId: string, localDate: string, tx?: TxClient): Promise<ChatThread> {
    const client = tx ?? this.prisma;
    await client.chatThread.createMany({ data: { userId, localDate }, skipDuplicates: true });
    const thread = await client.chatThread.findUnique({
      where: { userId_localDate: { userId, localDate } },
    });
    if (thread === null) {
      throw new Error('getOrCreateThread: ChatThread row missing after conflict-safe insert');
    }
    return thread;
  }

  /** Today's thread if it exists — the read path (GET /chat/thread, home). */
  findThread(userId: string, localDate: string, tx?: TxClient): Promise<ChatThread | null> {
    return (tx ?? this.prisma).chatThread.findUnique({
      where: { userId_localDate: { userId, localDate } },
    });
  }

  /**
   * Last ≤n messages of the thread in chronological order (oldest→newest). Query
   * DESC to grab the newest n, then reverse for context order (rules/10 #8).
   */
  async lastMessages(threadId: string, n: number, tx?: TxClient): Promise<ChatMessage[]> {
    const rows = await (tx ?? this.prisma).chatMessage.findMany({
      where: { threadId },
      orderBy: { createdAt: 'desc' },
      take: n,
    });
    return rows.reverse();
  }

  appendMessage(
    threadId: string,
    role: ChatRole,
    content: string,
    actionType?: ChatActionType | null,
    actionData?: Prisma.InputJsonValue,
    tx?: TxClient,
  ): Promise<ChatMessage> {
    return (tx ?? this.prisma).chatMessage.create({
      data: {
        threadId,
        role,
        content,
        actionType: actionType ?? null,
        actionData: actionData === undefined ? Prisma.JsonNull : actionData,
      },
    });
  }

  /**
   * The most recent assistant message's actionType (null if none) — the
   * clarify-once gate reads this to decide whether to convert a second clarify (D15).
   */
  async lastAssistantAction(threadId: string, tx?: TxClient): Promise<ChatActionType | null> {
    const last = await (tx ?? this.prisma).chatMessage.findFirst({
      where: { threadId, role: ChatRole.ASSISTANT },
      orderBy: { createdAt: 'desc' },
      select: { actionType: true },
    });
    return last?.actionType ?? null;
  }

  /**
   * The user's IANA timezone (module-scoped read of User, D21) — lets a read of
   * today's thread key its localDate without creating a Day or requiring onboarding.
   */
  async getUserTimezone(userId: string, tx?: TxClient): Promise<string | null> {
    const user = await (tx ?? this.prisma).user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return user?.timezone ?? null;
  }
}
