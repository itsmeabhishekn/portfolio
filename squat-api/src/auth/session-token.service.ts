import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

/** Demo sessions are short: long enough to look around, short enough not to linger. */
export const DEMO_SESSION_TTL_SECONDS = 60 * 60 * 2;

/**
 * `full` is a Supabase sign-in. `demo` is a read-only session on the public
 * demo account; JwtAuthGuard refuses every write that carries it.
 */
export type SessionScope = 'full' | 'demo';

interface DemoClaims {
  sub: string;
  scope?: string;
}

/**
 * Squat's own tokens, which now exist only for the demo. Real users carry a
 * Supabase access token instead (SupabaseTokenVerifier).
 */
@Injectable()
export class SessionTokenService {
  constructor(private readonly jwt: JwtService) {}

  issueDemo(userId: string): Promise<string> {
    const claims: DemoClaims = { sub: userId, scope: 'demo' };
    return this.jwt.signAsync(claims, { expiresIn: DEMO_SESSION_TTL_SECONDS });
  }

  /** The demo user id. Tokens from the Google sign-in era carry no demo scope and fail. */
  async readDemo(token: string): Promise<string> {
    let claims: DemoClaims;
    try {
      claims = await this.jwt.verifyAsync<DemoClaims>(token);
    } catch {
      throw new UnauthorizedException('Your session has expired.');
    }

    if (
      typeof claims.sub !== 'string' ||
      claims.sub.length === 0 ||
      claims.scope !== 'demo'
    ) {
      throw new UnauthorizedException('Your session has expired.');
    }
    return claims.sub;
  }
}
