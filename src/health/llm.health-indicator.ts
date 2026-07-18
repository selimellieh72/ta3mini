import { Injectable } from '@nestjs/common';
import { HealthIndicatorResult, HealthIndicatorService } from '@nestjs/terminus';
import { AppConfigService } from '../config/config.module';

const PING_TIMEOUT_MS = 2000;

// Reports LLM reachability in the /health payload but NEVER flips the overall
// status to 503 — the app is usable without the model (US-13, D7). This
// indicator therefore always resolves to `up()`; the `reachable` detail carries
// the real signal.
//
// Phase-0 note: this pings `${LLM_BASE_URL}/models` directly. Once the LLM seam
// lands (Phase 4), this should call `LLM_CLIENT.ping()` instead so that only
// src/llm speaks HTTP to the model (rules/00). health is an allowed LLM importer.
@Injectable()
export class LlmHealthIndicator {
  constructor(
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly config: AppConfigService,
  ) {}

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const session = this.healthIndicatorService.check(key);
    const reachable = await this.ping();
    return session.up({ reachable });
  }

  private async ping(): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
    try {
      const response = await fetch(`${this.config.get('LLM_BASE_URL')}/models`, {
        method: 'GET',
        signal: controller.signal,
        headers: { Authorization: `Bearer ${this.config.get('LLM_API_KEY')}` },
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
