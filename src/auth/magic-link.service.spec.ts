import { MagicLinkPurpose } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { sha256 } from '../common/utils/hash';
import { AppConfigService } from '../config/config.module';
import { UnitOfWork, TxClient } from '../prisma/unit-of-work';
import { MagicLinkRepository } from './magic-link.repository';
import { MagicLinkService } from './magic-link.service';

// Services are tested against faked repositories — never Prisma (rules/40). The
// guarded consume + concurrency live in the repository integration spec.
describe('MagicLinkService', () => {
  // The repo is fully mocked, so the tx value is never inspected.
  const txStub: TxClient = {} as Partial<TxClient> as TxClient;

  let service: MagicLinkService;
  let repo: {
    acquireEmailLock: jest.Mock;
    hasRecentValidToken: jest.Mock;
    invalidatePriorTokens: jest.Mock;
    create: jest.Mock;
    consume: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      acquireEmailLock: jest.fn().mockResolvedValue(undefined),
      hasRecentValidToken: jest.fn().mockResolvedValue(false),
      invalidatePriorTokens: jest.fn().mockResolvedValue(undefined),
      create: jest.fn().mockResolvedValue(undefined),
      consume: jest.fn().mockResolvedValue(null),
    };
    const uow = {
      run: jest.fn((fn: (tx: TxClient) => Promise<string | null>) => fn(txStub)),
    };
    const config = {
      get: jest.fn((key: string) => (key === 'APP_URL' ? 'https://app.test' : '')),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        MagicLinkService,
        { provide: MagicLinkRepository, useValue: repo },
        { provide: UnitOfWork, useValue: uow },
        { provide: AppConfigService, useValue: config },
      ],
    }).compile();

    service = moduleRef.get(MagicLinkService);
  });

  describe('issueLoginLink', () => {
    it('normalizes the email, invalidates prior LOGIN tokens, and mints a 15-min token', async () => {
      const link = await service.issueLoginLink('  User@Example.COM ');

      expect(repo.acquireEmailLock).toHaveBeenCalledWith('user@example.com', txStub);
      expect(repo.invalidatePriorTokens).toHaveBeenCalledWith(
        'user@example.com',
        MagicLinkPurpose.LOGIN,
        expect.any(Date),
        txStub,
      );
      expect(repo.create).toHaveBeenCalledTimes(1);

      const input = repo.create.mock.calls[0][0];
      expect(input.email).toBe('user@example.com');
      expect(input.purpose).toBe(MagicLinkPurpose.LOGIN);
      const ttlMs = input.expiresAt.getTime() - Date.now();
      expect(ttlMs).toBeGreaterThan(14 * 60 * 1000);
      expect(ttlMs).toBeLessThanOrEqual(15 * 60 * 1000);

      expect(link).toMatch(/^https:\/\/app\.test\/auth\/callback\?token=.+/);
    });

    it('skips silently (returns null) when a fresh LOGIN token exists (<30s)', async () => {
      repo.hasRecentValidToken.mockResolvedValueOnce(true);

      const link = await service.issueLoginLink('user@example.com');

      expect(link).toBeNull();
      expect(repo.invalidatePriorTokens).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  describe('consume', () => {
    it('hashes the raw token and returns the consumed token; a second consume returns null', async () => {
      repo.consume.mockResolvedValueOnce({ email: 'a@b.com', purpose: MagicLinkPurpose.LOGIN });

      const first = await service.consume('raw-token');
      expect(first).toEqual({ email: 'a@b.com', purpose: MagicLinkPurpose.LOGIN });
      expect(repo.consume).toHaveBeenCalledWith(sha256('raw-token'), expect.any(Date));

      repo.consume.mockResolvedValueOnce(null);
      const second = await service.consume('raw-token');
      expect(second).toBeNull();
    });
  });

  describe('mintAutoLoginLink', () => {
    it('mints a 24h AUTO_LOGIN token under the email lock and invalidates NO prior tokens', async () => {
      const link = await service.mintAutoLoginLink('user@example.com');

      // Advisory lock still serializes concurrent mints (D16)...
      expect(repo.acquireEmailLock).toHaveBeenCalledWith('user@example.com', txStub);
      // ...but each AUTO_LOGIN link lives its full 24h TTL — an unclicked earlier
      // nudge must survive, so nothing is invalidated (D6/rules-10 #5).
      expect(repo.invalidatePriorTokens).not.toHaveBeenCalled();

      const input = repo.create.mock.calls[0][0];
      expect(input.purpose).toBe(MagicLinkPurpose.AUTO_LOGIN);
      const ttlMs = input.expiresAt.getTime() - Date.now();
      expect(ttlMs).toBeGreaterThan(23 * 60 * 60 * 1000);
      expect(ttlMs).toBeLessThanOrEqual(24 * 60 * 60 * 1000);

      expect(link).toMatch(/^https:\/\/app\.test\/auth\/callback\?token=.+/);
    });
  });
});
