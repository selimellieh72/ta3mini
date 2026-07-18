import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

// The authenticated principal attached to the request by the (Phase-1) JWT
// strategy. Stubbed now so controllers/tests can type against it.
export interface AuthUser {
  userId: string;
  email: string;
}

type RequestWithUser = Request & { user?: AuthUser };

export const CurrentUser = createParamDecorator(
  (_data: string | undefined, ctx: ExecutionContext): AuthUser | undefined => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    return request.user;
  },
);
