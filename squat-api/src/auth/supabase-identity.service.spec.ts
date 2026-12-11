import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from '@jest/globals';
import { SignJWT, type JWTPayload } from 'jose';
import { SupabaseTokenService } from './supabase-identity.service.js';

const URL = 'https://project-ref.supabase.co';
const ISSUER = `${URL}/auth/v1`;
const SECRET = 'legacy-supabase-jwt-secret-of-at-least-32-chars';
const USER_ID = '7d0f6a2e-3c4b-4f1e-9a8d-2b5c6e7f8a90';

// The legacy shared secret lets these tests sign real tokens without a network.
const service = new SupabaseTokenService({
  getOrThrow: () => URL,
  get: () => SECRET,
} as unknown as ConfigService);

function sign(
  claims: JWTPayload = {},
  options: { issuer?: string; secret?: string; expiresIn?: string } = {},
): Promise<string> {
  return new SignJWT({
    role: 'authenticated',
    email: 'lifter@example.test',
    app_metadata: { provider: 'google', providers: ['google'] },
    user_metadata: { full_name: 'Lifter One' },
    ...claims,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(USER_ID)
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime(options.expiresIn ?? '1h')
    .sign(new TextEncoder().encode(options.secret ?? SECRET));
}

describe('SupabaseTokenService', () => {
  it('recognizes tokens from this project only', async () => {
    expect(service.recognizes(await sign())).toBe(true);
    expect(
      service.recognizes(await sign({}, { issuer: 'https://other.supabase.co/auth/v1' })),
    ).toBe(false);
    expect(service.recognizes('not-a-jwt')).toBe(false);
  });

  it('reads the identity from a valid Google sign-in', async () => {
    await expect(service.verify(await sign())).resolves.toEqual({
      sub: USER_ID,
      email: 'lifter@example.test',
      displayName: 'Lifter One',
      viaGoogle: true,
    });
  });

  it('falls back to the email for a missing name', async () => {
    const identity = await service.verify(await sign({ user_metadata: {} }));
    expect(identity.displayName).toBe('lifter@example.test');
  });

  it('does not take the provider from user-editable metadata', async () => {
    const identity = await service.verify(
      await sign({
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: { provider: 'google' },
      }),
    );
    expect(identity.viaGoogle).toBe(false);
  });

  it.each([
    ['a wrong signature', () => sign({}, { secret: 'x'.repeat(40) })],
    ['an expired token', () => sign({}, { expiresIn: '-1m' })],
    ['an anonymous user', () => sign({ is_anonymous: true })],
    ['the anon key role', () => sign({ role: 'anon' })],
    ['no email', () => sign({ email: '' })],
  ])('rejects %s', async (_case, make) => {
    await expect(service.verify(await make())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
