import { Injectable } from '@nestjs/common';
import { HealthIndicatorResult, HealthIndicatorService } from '@nestjs/terminus';
import { PrismaService } from '../prisma/prisma.service';

// DB ping. This is the ONLY check that governs the overall /health status (§5).
// Importing PrismaService here is explicitly allowed by the boundary lint rule
// (src/health/** is excluded — see .eslintrc.cjs, rules/00 D21).
@Injectable()
export class PrismaHealthIndicator {
  constructor(
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly prisma: PrismaService,
  ) {}

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const session = this.healthIndicatorService.check(key);
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return session.up();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'database unreachable';
      return session.down({ message });
    }
  }
}
