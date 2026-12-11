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
import type {
  SupabaseIdentity,
  SupabaseTokenVerifier,
} from './supabase-identity.service.js';

const user = { id: 'user-1', email: 'a@example.test', displayName: 'A' };
const identity: SupabaseIdentity = {
  sub: '7d0f6a2e-3c4b-4f1e-9a8d-2b5c6e7f8a90',
  email: user.email,
  displayName: user.displayName,
  viaGoogle: true,
};
const SUPABASE_TOKEN = 'supabase-access-token';

function contextFor(request: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  // Real demo JWTs: the scope claim round-trips through signing and verification.
  const secret = 'test-secret-that-is-long-enough-123456';
  const tokens = new SessionTokenService(new JwtService({ secret }));
  const auth = { loadUser: mockFn(), resolveUser: mockFn() };
  const supabase = {
    recognizes: (token: string) => token === SUPABASE_TOKEN,
    verify: mockFn(),
  };
  const reflector = { getAllAndOverride: mockFn() };
  let guard: JwtAuthGuard;

  beforeEach(() => {
    jest.resetAllMocks();
    auth.loadUser.mockResolvedValue(user as never);
    auth.resolveUser.mockResolvedValue(user as never);
    supabase.verify.mockResolvedValue(identity as never);
    reflector.getAllAndOverride.mockReturnValue(false as never);
    guard = new JwtAuthGuard(
      auth as unknown as AuthService,
      tokens,
      supabase as unknown as SupabaseTokenVerifier,
      reflector as unknown as Reflector,
    );
  });

  function run(method: string, token: string) {
    const req: Record<string, unknown> = {
      method,
      headers: { authorization: `Bearer ${token}` },
    };
    return { req, result: guard.canActivate(contextFor(req)) };
  }

  it('lets a Supabase session write as the resolved user', async () => {
    const { req, result } = run('POST', SUPABASE_TOKEN);

    await expect(result).resolves.toBe(true);
    expect(supabase.verify).toHaveBeenCalledWith(SUPABASE_TOKEN);
    expect(auth.resolveUser).toHaveBeenCalledWith(identity);
    expect(req.user).toEqual(user);
    expect(req.sessionScope).toBe('full');
  });

  it('rejects a Supabase token that fails verification', async () => {
    supabase.verify.mockRejectedValue(
      new UnauthorizedException('Your session has expired.') as never,
    );

    await expect(run('GET', SUPABASE_TOKEN).result).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(auth.resolveUser).not.toHaveBeenCalled();
  });

  it('lets a demo session read', async () => {
    const { req, result } = run('GET', await tokens.issueDemo('demo-1'));

    await expect(result).resolves.toBe(true);
    expect(auth.loadUser).toHaveBeenCalledWith('demo-1');
    expect(req.sessionScope).toBe('demo');
  });

  it.each(['POST', 'PATCH', 'PUT', 'DELETE'])(
    'refuses %s from a demo session before touching the database',
    async (method) => {
      const { result } = run(method, await tokens.issueDemo('demo-1'));

      await expect(result).rejects.toBeInstanceOf(ForbiddenException);
      expect(auth.loadUser).not.toHaveBeenCalled();
    },
  );

  it('rejects a full session token from the Google sign-in era', async () => {
    const legacy = await new JwtService({ secret }).signAsync({ sub: 'user-1' });

    await expect(run('GET', legacy).result).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(auth.loadUser).not.toHaveBeenCalled();
  });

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
