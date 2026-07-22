import { LlmClient, LlmMessage, LlmUnavailableError } from '../../src/llm/llm.types';

// A scripted LlmClient for unit + e2e use (rules/40). `complete()` shifts the
// next scripted entry off the queue:
//   { json }      → returns JSON.stringify(json)
//   { raw }       → returns the raw string verbatim (for malformed-output tests)
//   { error }     → throws LlmUnavailableError (simulates a timeout/outage)
// A drained script also throws LlmUnavailableError. `ping()` is configurable and
// defaults to reachable. `calls` records every completion for assertions (e.g.
// verifying the repair retry ran a second time).
export type LlmScriptEntry = { json: object } | { raw: string } | { error: true };

export class FakeLlmClient implements LlmClient {
  private readonly script: LlmScriptEntry[];
  private pingResult: boolean;
  public readonly calls: LlmMessage[][] = [];

  constructor(script: LlmScriptEntry[] = [], pingResult = true) {
    this.script = [...script];
    this.pingResult = pingResult;
  }

  complete(messages: LlmMessage[]): Promise<string> {
    this.calls.push(messages);
    const entry = this.script.shift();
    if (entry === undefined || 'error' in entry) {
      return Promise.reject(new LlmUnavailableError());
    }
    if ('json' in entry) {
      return Promise.resolve(JSON.stringify(entry.json));
    }
    return Promise.resolve(entry.raw);
  }

  setPing(result: boolean): void {
    this.pingResult = result;
  }

  ping(): Promise<boolean> {
    return Promise.resolve(this.pingResult);
  }
}
