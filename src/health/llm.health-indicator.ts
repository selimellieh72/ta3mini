import { Inject, Injectable } from '@nestjs/common';
import { LLM_CLIENT, LlmClient } from '../llm/llm.types';

// The LLM's reachability for the /health payload — deliberately computed OUTSIDE
// the Terminus aggregate. Terminus flips the overall status to 503 on ANY `down`
// detail, but the app is usable without the model (US-13, D7, §5): overall status
// must be governed by the DB check alone. So this is NOT a HealthIndicator that
// joins `health.check([...])`; the controller calls it separately and merges the
// result into the response. health is an allowed LLM importer (rules/00), and
// delegating to the seam's ping() keeps LLM_BASE_URL/LLM_API_KEY inside src/llm.
export type LlmHealthStatus = { status: 'up' | 'down' };

@Injectable()
export class LlmHealthIndicator {
  constructor(@Inject(LLM_CLIENT) private readonly llm: LlmClient) {}

  /** ping() never throws (rules/30) — a false result reports `down`, never a 503. */
  async status(): Promise<LlmHealthStatus> {
    const reachable = await this.llm.ping();
    return { status: reachable ? 'up' : 'down' };
  }
}
