import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckResult, HealthCheckService } from '@nestjs/terminus';
import { Public } from '../common/decorators/public.decorator';
import { LlmHealthIndicator } from './llm.health-indicator';
import { PrismaHealthIndicator } from './prisma.health-indicator';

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
  @ApiOkResponse({ description: 'DB reachable; LLM reachability reported in details.' })
  check(): Promise<HealthCheckResult> {
    return this.health.check([() => this.prisma.isHealthy('db'), () => this.llm.isHealthy('llm')]);
  }
}
