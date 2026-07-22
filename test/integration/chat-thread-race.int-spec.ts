import { ChatRole, PrismaClient } from '@prisma/client';
import { ChatRepository } from '../../src/chat/chat.repository';
import { PrismaService } from '../../src/prisma/prisma.service';
import { UnitOfWork } from '../../src/prisma/unit-of-work';
import { resetDb } from '../support/test-db';

// Integration tier (rules/40): the real object graph against the test Postgres.
// Proves F3 — getOrCreateThread's conflict-safe insert (INSERT .. ON CONFLICT DO
// NOTHING) never raises P2002 inside chat's tx1, which would poison the whole
// transaction (Postgres 25P02) and 500 a concurrent first message of the day.
// Mirrors test/integration/day-race.int-spec.ts's mechanism proof.
describe('Chat-thread-creation race (integration)', () => {
  let prisma: PrismaClient;
  let uow: UnitOfWork;
  let chatRepo: ChatRepository;

  beforeAll(() => {
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDb(prisma);
    const service = prisma as PrismaService;
    uow = new UnitOfWork(service);
    chatRepo = new ChatRepository(service);
  });

  // Deterministic mechanism proof: the racer already committed today's thread
  // (it won between this tx's read and its would-be write). The conflict-safe get
  // must return that row without raising AND leave the enclosing tx usable — a
  // follow-up write in the same tx must still commit. The old create+catch threw
  // P2002 inside the tx, aborting it (25P02) and killing the whole chat turn.
  it('a conflict-safe get of an already-created thread leaves the enclosing tx usable', async () => {
    const user = await prisma.user.create({ data: { email: 'chat-race@example.com' } });
    const date = '2026-07-19';
    const winner = await prisma.chatThread.create({ data: { userId: user.id, localDate: date } });

    const thread = await uow.run(async (tx) => {
      const raced = await chatRepo.getOrCreateThread(user.id, date, tx);
      await chatRepo.appendMessage(
        raced.id,
        ChatRole.USER,
        'I had a shawarma',
        null,
        undefined,
        tx,
      );
      return raced;
    });

    expect(thread.id).toBe(winner.id);
    // The follow-up write committed → the tx was never aborted.
    const messages = await prisma.chatMessage.findMany({ where: { threadId: winner.id } });
    expect(messages).toHaveLength(1);
    expect(messages[0]?.content).toBe('I had a shawarma');
    expect(await prisma.chatThread.count({ where: { userId: user.id } })).toBe(1);
  });

  // End-to-end proof: two first-gets race the same fresh thread, each inside its
  // own transaction. Both must resolve to the one shared thread without raising.
  it('two concurrent first-gets share a single thread without raising', async () => {
    const user = await prisma.user.create({ data: { email: 'chat-race2@example.com' } });
    const date = '2026-07-19';

    const [a, b] = await Promise.all([
      uow.run((tx) => chatRepo.getOrCreateThread(user.id, date, tx)),
      uow.run((tx) => chatRepo.getOrCreateThread(user.id, date, tx)),
    ]);

    expect(a.id).toBe(b.id);
    expect(await prisma.chatThread.count({ where: { userId: user.id } })).toBe(1);
  });
});
