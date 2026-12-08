import type { Request } from 'express';
import type { SessionScope } from '../auth/session-token.service.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
}

export type RequestWithUser = Request & {
  user: AuthenticatedUser;
  sessionScope: SessionScope;
};
