import { ServiceUnavailableException } from '@nestjs/common';
import { HealthCheckService } from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { LlmHealthIndicator } from './llm.health-indicator';
import { PrismaHealthIndicator } from './prisma.health-indicator';

// F8: the LLM state is computed OUTSIDE the Terminus aggregate (§5, D7). Overall
// status is governed by the DB check alone — a down model reports `llm.status:
// "down"` in the payload but never flips the endpoint to 503.
describe('HealthController', () => {
  let controller: HealthController;
  let health: { check: jest.Mock };
  let llm: { status: jest.Mock };

  const dbOk = {
    status: 'ok',
    info: { db: { status: 'up' } },
    error: {},
    details: { db: { status: 'up' } },
  };

  beforeEach(async () => {
    health = { check: jest.fn().mockResolvedValue(dbOk) };
    llm = { status: jest.fn().mockResolvedValue({ status: 'up' }) };

    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: HealthCheckService, useValue: health },
        { provide: PrismaHealthIndicator, useValue: {} },
        { provide: LlmHealthIndicator, useValue: llm },
      ],
    }).compile();
    controller = moduleRef.get(HealthController);
  });

  it('aggregates ONLY the DB check — the LLM never enters health.check()', async () => {
    await controller.check();
    expect(health.check).toHaveBeenCalledTimes(1);
    expect(health.check.mock.calls[0][0]).toHaveLength(1); // db only
  });

  it('merges llm.status "up" beside the DB-governed result', async () => {
    const res = await controller.check();
    expect(res.status).toBe('ok');
    expect(res.llm).toEqual({ status: 'up' });
  });

  it('reports llm.status "down" WITHOUT flipping the overall status (US-13)', async () => {
    llm.status.mockResolvedValue({ status: 'down' });
    const res = await controller.check();
    expect(res.status).toBe('ok'); // DB governs; a down model never 503s
    expect(res.llm).toEqual({ status: 'down' });
  });

  it('lets a DB check failure surface as 503 and never consults the LLM', async () => {
    health.check.mockRejectedValue(new ServiceUnavailableException());
    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(llm.status).not.toHaveBeenCalled();
  });
});
