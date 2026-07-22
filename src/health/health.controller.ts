import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckResult, HealthCheckService } from '@nestjs/terminus';
import { Public } from '../common/decorators/public.decorator';
import { LlmHealthIndicator, LlmHealthStatus } from './llm.health-indicator';
import { PrismaHealthIndicator } from './prisma.health-indicator';

// The /health payload is the DB-governed Terminus result plus an `llm` status
// computed OUTSIDE the aggregate (§5, D7). Overall HTTP status is 200 whenever
// the DB is reachable — even with the model down — and only 503 when the DB check
// fails (health.check() throws it). Keeping the LLM out of the checks array is
// the whole point: Terminus would otherwise flip the overall status on a `down`
// LLM and let orchestration restart a healthy API over an OpenRouter blip.
export type HealthResponse = HealthCheckResult & { llm: LlmHealthStatus };

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prisma: PrismaHealthIndicator,
    private readonly llm: LlmHealthIndicator,
  ) {}

  @Get()
  @Public()
  @HealthCheck()
  @ApiOperation({
    summary: 'Liveness. Overall status is governed by the DB only; LLM is a non-blocking detail.',
  })
  @ApiOkResponse({
    description:
      'DB reachable; `llm.status` reports model reachability (up|down) without gating status.',
  })
  async check(): Promise<HealthResponse> {
    // DB alone governs the overall status — check() throws 503 if it fails,
    // short-circuiting before the LLM is even consulted (§5).
    const result = await this.health.check([() => this.prisma.isHealthy('db')]);
    const llm = await this.llm.status();
    return { ...result, llm };
  }
}
