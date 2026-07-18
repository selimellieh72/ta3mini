import { MagicLinkPurpose, PrismaClient } from '@prisma/client';
import { MagicLinkRepository } from '../../src/auth/magic-link.repository';
import { sha256 } from '../../src/common/utils/hash';
import { PrismaService } from '../../src/prisma/prisma.service';
import { resetDb } from '../support/test-db';

// Repository tier: runs against the real dev Postgres (rules/40). Proves the
// guarded consume flips exactly one row and that a concurrent double-consume has
// exactly one winner (rules/10 #4).
describe('MagicLinkRepository (integration)', () => {
  let prisma: PrismaClient;
  let repo: MagicLinkRepository;

  beforeAll(() => {
    prisma = new PrismaClient();
    repo = new MagicLinkRepository(prisma as PrismaService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDb(prisma);
  });

  async function seedToken(params: {
    raw: string;
    expiresAt: Date;
    email?: string;
    purpose?: MagicLinkPurpose;
    consumedAt?: Date | null;
    invalidatedAt?: Date | null;
  }): Promise<void> {
    await prisma.magicLinkToken.create({
      data: {
        email: params.email ?? 'test@example.com',
        tokenHash: sha256(params.raw),
        purpose: params.purpose ?? MagicLinkPurpose.LOGIN,
        expiresAt: params.expiresAt,
        consumedAt: params.consumedAt ?? null,
        invalidatedAt: params.invalidatedAt ?? null,
      },
    });
  }

  it('consumes a valid token exactly once (guarded updateMany flips one row)', async () => {
    const now = new Date();
    await seedToken({ raw: 'valid-1', expiresAt: new Date(now.getTime() + 60_000) });

    const first = await repo.consume(sha256('valid-1'), now);
    expect(first).toEqual({ email: 'test@example.com', purpose: MagicLinkPurpose.LOGIN });

    const row = await prisma.magicLinkToken.findUnique({ where: { tokenHash: sha256('valid-1') } });
    expect(row?.consumedAt).not.toBeNull();

    const second = await repo.consume(sha256('valid-1'), new Date());
    expect(second).toBeNull();
  });

  it('rejects an expired token', async () => {
    const now = new Date();
    await seedToken({ raw: 'expired-1', expiresAt: new Date(now.getTime() - 1_000) });
    expect(await repo.consume(sha256('expired-1'), now)).toBeNull();
  });

  it('rejects an invalidated token', async () => {
    const now = new Date();
    await seedToken({
      raw: 'inv-1',
      expiresAt: new Date(now.getTime() + 60_000),
      invalidatedAt: new Date(),
    });
    expect(await repo.consume(sha256('inv-1'), now)).toBeNull();
  });

  it('returns null for an unknown token', async () => {
    expect(await repo.consume(sha256('does-not-exist'), new Date())).toBeNull();
  });

  it('lets exactly one of two concurrent consumes win', async () => {
    const now = new Date();
    await seedToken({ raw: 'race-1', expiresAt: new Date(now.getTime() + 60_000) });
    const hash = sha256('race-1');

    const [a, b] = await Promise.all([repo.consume(hash, now), repo.consume(hash, now)]);

    const winners = [a, b].filter((result) => result !== null);
    expect(winners).toHaveLength(1);
  });

  it('issuance under the advisory lock invalidates priors and leaves one valid token', async () => {
    const email = 'issue@example.com';
    const now = new Date();
    await seedToken({ raw: 'old', email, expiresAt: new Date(now.getTime() + 60_000) });

    await prisma.$transaction(async (tx) => {
      await repo.acquireEmailLock(email, tx);
      await repo.invalidatePriorTokens(email, MagicLinkPurpose.LOGIN, now, tx);
      await repo.create(
        {
          email,
          tokenHash: sha256('new'),
          purpose: MagicLinkPurpose.LOGIN,
          expiresAt: new Date(now.getTime() + 15 * 60_000),
        },
        tx,
      );
    });

    const stillValid = await prisma.magicLinkToken.findMany({
      where: { email, consumedAt: null, invalidatedAt: null },
    });
    expect(stillValid).toHaveLength(1);
    expect(stillValid[0]?.tokenHash).toBe(sha256('new'));
  });
});
