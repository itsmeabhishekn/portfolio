import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { mockFn } from '../testing/mock-fn.js';
import type { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { SessionTokenService } from './session-token.service.js';

const user = { id: 'user-1', email: 'a@example.test', displayName: 'A' };

function contextFor(request: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  // Real JWTs: the scope claim round-trips through signing and verification.
  const tokens = new SessionTokenService(
    new JwtService({ secret: 'test-secret-that-is-long-enough-123456' }),
  );
  const auth = { loadUser: mockFn() };
  const reflector = { getAllAndOverride: mockFn() };
  let guard: JwtAuthGuard;

  beforeEach(() => {
    jest.resetAllMocks();
    auth.loadUser.mockResolvedValue(user as never);
    reflector.getAllAndOverride.mockReturnValue(false as never);
    guard = new JwtAuthGuard(
      auth as unknown as AuthService,
      tokens,
      reflector as unknown as Reflector,
    );
  });

  async function request(method: string, scope: 'full' | 'demo') {
    const token = await tokens.issue('user-1', scope);
    const req: Record<string, unknown> = {
      method,
      headers: { authorization: `Bearer ${token}` },
    };
    return { req, run: () => guard.canActivate(contextFor(req)) };
  }

  it('lets a full session write', async () => {
    const { req, run } = await request('POST', 'full');

    await expect(run()).resolves.toBe(true);
    expect(req.user).toEqual(user);
    expect(req.sessionScope).toBe('full');
  });

  it('lets a demo session read', async () => {
    const { req, run } = await request('GET', 'demo');

    await expect(run()).resolves.toBe(true);
    expect(req.sessionScope).toBe('demo');
  });

  it.each(['POST', 'PATCH', 'PUT', 'DELETE'])(
    'refuses %s from a demo session before touching the database',
    async (method) => {
      const { run } = await request(method, 'demo');

      await expect(run()).rejects.toBeInstanceOf(ForbiddenException);
      expect(auth.loadUser).not.toHaveBeenCalled();
    },
  );

  it('still requires a token', async () => {
    const req = { method: 'GET', headers: {} };

    await expect(guard.canActivate(contextFor(req))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('skips checks on public routes', async () => {
    reflector.getAllAndOverride.mockReturnValue(true as never);
    const req = { method: 'POST', headers: {} };

    await expect(guard.canActivate(contextFor(req))).resolves.toBe(true);
  });
});
