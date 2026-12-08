import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { SessionScope } from '../auth/session-token.service.js';
import type {
  AuthenticatedUser,
  RequestWithUser,
} from './authenticated-user.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    return request.user;
  },
);

/** `demo` when the request carries a read-only demo session, else `full`. */
export const CurrentSessionScope = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionScope => {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    return request.sessionScope ?? 'full';
  },
);
