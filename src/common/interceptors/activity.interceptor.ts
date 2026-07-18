import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Request } from 'express';
import { UsersService } from '../../users/users.service';
import { AuthUser } from '../decorators/current-user.decorator';

type RequestWithUser = Request & { user?: AuthUser };

// Global interceptor (APP_INTERCEPTOR): stamps User.lastActiveAt on any
// authenticated request so "any app activity cancels the rest of today's nudges"
// (US-14, D5). Fire-and-forget and throttled to once/minute in UsersService, so
// it never delays or fails the request — a failed stamp is only logged.
@Injectable()
export class ActivityInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ActivityInterceptor.name);

  constructor(private readonly users: UsersService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() === 'http') {
      const request = context.switchToHttp().getRequest<RequestWithUser>();
      const principal = request.user;
      if (principal) {
        void this.users.registerActivity(principal.userId, new Date()).catch((error: Error) => {
          this.logger.warn(`Failed to record activity for ${principal.userId}: ${error.message}`);
        });
      }
    }
    return next.handle();
  }
}
