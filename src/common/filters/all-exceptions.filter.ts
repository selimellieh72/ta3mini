import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

// The single place that shapes error responses (rules/20). Contract:
// `{ error: "<snake_case_code>", message?: "…" }`. HttpException bodies that
// already carry an `error` key (Nest's own exceptions, and LlmUnavailableError
// which owns its 503 body) pass through untouched — the filter never needs to
// import from src/llm (boundary-safe, D14).

interface ErrorBody {
  error: string;
  message?: string;
}

// Nest's structured HttpException body — enough of it to inspect `error`/`message`.
interface NestExceptionBody {
  error?: string;
  message?: string | string[];
}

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
        // Already conforms to the contract — send verbatim.
        response.status(status).json(raw);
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
