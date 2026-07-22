import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

// The single place that shapes error responses (rules/20). Contract: domain
// errors are `{ error: "<snake_case_code>", message: "…" }`. HttpException bodies
// that already carry an `error` key are inspected: the two contractually
// message-shaped codes below pass through byte-for-byte, and every other
// error-carrying body is guaranteed a `message` (kept if present, else derived).
// Matched on the code string, so the filter never imports from src/llm
// (boundary-safe, D14).

interface ErrorBody {
  error: string;
  message?: string;
}

// Nest's structured HttpException body — enough of it to inspect `error`/`message`.
interface NestExceptionBody {
  error?: string;
  message?: string | string[];
}

// Error codes whose body is deliberately NOT `{ error, message }` and must reach
// the client verbatim: `llm_unavailable` owns its own `retryable` flag (D14), and
// `link_invalid` is intentionally message-less (rules/20 — every missing/expired/
// used magic link shares one opaque body, leaking nothing).
const VERBATIM_ERROR_CODES = new Set(['llm_unavailable', 'link_invalid']);

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: Error, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();

      if (typeof raw === 'object' && this.carriesErrorKey(raw)) {
        response.status(status).json(this.ensureContractBody(raw, exception));
        return;
      }

      const message = typeof raw === 'string' ? raw : (this.messageFrom(raw) ?? exception.message);
      response
        .status(status)
        .json({ error: this.codeForStatus(status), message } satisfies ErrorBody);
      return;
    }

    this.logger.error(
      `Unhandled exception on ${request.method} ${request.url}`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: 'internal_error',
      message: 'An unexpected error occurred.',
    } satisfies ErrorBody);
  }

  private carriesErrorKey(raw: object): boolean {
    const body = raw as NestExceptionBody;
    return typeof body.error === 'string';
  }

  /**
   * An error-carrying body, made contract-compliant. The two VERBATIM_ERROR_CODES
   * pass through byte-for-byte; any other code is guaranteed a non-empty `message`
   * (an existing one wins; otherwise it is derived).
   */
  private ensureContractBody(raw: object, exception: HttpException): object {
    const body = raw as NestExceptionBody;
    const code = body.error;
    if (typeof code !== 'string' || VERBATIM_ERROR_CODES.has(code)) {
      return raw;
    }
    const existing = this.messageFrom(raw);
    if (existing !== undefined && existing !== '') {
      return raw;
    }
    return { ...body, message: this.deriveMessage(code, exception) };
  }

  /**
   * A message for an error-only domain body: the exception's own message when
   * it is meaningful (non-empty and not just the code echoed back), otherwise a
   * humanized form of the snake_case code ("profile_not_found" → "Profile not found").
   */
  private deriveMessage(code: string, exception: HttpException): string {
    const own = exception.message;
    if (own !== '' && own !== code) {
      return own;
    }
    return this.humanize(code);
  }

  private humanize(code: string): string {
    const words = code.split('_').filter((word) => word.length > 0);
    if (words.length === 0) {
      return code;
    }
    return words
      .map((word, index) => (index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word))
      .join(' ');
  }

  private messageFrom(raw: object): string | undefined {
    const body = raw as NestExceptionBody;
    if (Array.isArray(body.message)) {
      return body.message.join(', ');
    }
    return body.message;
  }

  private codeForStatus(status: number): string {
    const name = HttpStatus[status];
    return typeof name === 'string' ? name.toLowerCase() : 'error';
  }
}
