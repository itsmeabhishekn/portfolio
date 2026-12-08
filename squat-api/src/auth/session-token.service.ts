import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

/** Demo sessions are short: long enough to look around, short enough not to linger. */
export const DEMO_SESSION_TTL_SECONDS = 60 * 60 * 2;

/**
 * `demo` marks a read-only session for the public demo account. Only
 * POST /auth/demo issues it; JwtAuthGuard refuses every write that carries it.
 */
export type SessionScope = 'full' | 'demo';

interface SessionClaims {
  sub: string;
  scope?: SessionScope;
}

export interface SessionInfo {
  userId: string;
  scope: SessionScope;
}

@Injectable()
export class SessionTokenService {
  constructor(private readonly jwt: JwtService) {}

  async issue(userId: string, scope: SessionScope = 'full'): Promise<string> {
    const claims: SessionClaims =
      scope === 'demo' ? { sub: userId, scope } : { sub: userId };
    return this.jwt.signAsync(claims, {
      expiresIn:
        scope === 'demo' ? DEMO_SESSION_TTL_SECONDS : SESSION_TTL_SECONDS,
    });
  }

  async read(token: string): Promise<SessionInfo> {
    let claims: SessionClaims;
    try {
      claims = await this.jwt.verifyAsync<SessionClaims>(token);
    } catch {
      throw new UnauthorizedException('Your session has expired.');
    }

    if (typeof claims.sub !== 'string' || claims.sub.length === 0) {
      throw new UnauthorizedException('Your session has expired.');
    }

    // Tokens issued before scopes existed carry none: they are full sessions.
    return { userId: claims.sub, scope: claims.scope === 'demo' ? 'demo' : 'full' };
  }

  async readUserId(token: string): Promise<string> {
    return (await this.read(token)).userId;
  }
}
