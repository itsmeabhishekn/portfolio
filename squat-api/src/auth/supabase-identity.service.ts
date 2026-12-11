import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createRemoteJWKSet,
  decodeJwt,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyOptions,
} from 'jose';

export interface SupabaseIdentity {
  /** Supabase Auth user id. */
  sub: string;
  email: string;
  displayName: string;
  /** Signed in with Google, so Google has verified the email. */
  viaGoogle: boolean;
}

const EXPIRED = 'Your session has expired.';

/**
 * Verifies access tokens from the portfolio's Supabase project, the one login
 * shared by Squat, the habit tracker and the job tracker.
 */
export abstract class SupabaseTokenVerifier {
  /** True when the token claims to come from Supabase. Says nothing about validity. */
  abstract recognizes(token: string): boolean;
  abstract verify(token: string): Promise<SupabaseIdentity>;
}

@Injectable()
export class SupabaseTokenService extends SupabaseTokenVerifier {
  private readonly issuer: string;
  private readonly secret: Uint8Array | null;
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(config: ConfigService) {
    super();
    const url = config.getOrThrow<string>('SUPABASE_URL').replace(/\/+$/, '');
    this.issuer = `${url}/auth/v1`;
    // Projects on the legacy shared secret sign with HS256; projects on signing
    // keys publish their public keys. The key set is fetched lazily and cached.
    const secret = config.get<string>('SUPABASE_JWT_SECRET')?.trim();
    this.secret = secret ? new TextEncoder().encode(secret) : null;
    this.jwks = createRemoteJWKSet(
      new URL(`${this.issuer}/.well-known/jwks.json`),
    );
  }

  recognizes(token: string): boolean {
    try {
      return decodeJwt(token).iss === this.issuer;
    } catch {
      return false;
    }
  }

  async verify(token: string): Promise<SupabaseIdentity> {
    const claims = await this.readClaims(token);

    if (
      typeof claims.sub !== 'string' ||
      claims.sub.length === 0 ||
      claims.role !== 'authenticated' ||
      claims.is_anonymous === true
    ) {
      throw new UnauthorizedException(EXPIRED);
    }

    const email = typeof claims.email === 'string' ? claims.email.trim() : '';
    if (email.length === 0) {
      throw new UnauthorizedException(
        'Your account has no email address. Sign in with Google.',
      );
    }

    // app_metadata is written by Supabase only; user_metadata is user-editable,
    // so it is trusted for the display name and nothing else.
    const app = record(claims.app_metadata);
    const providers = Array.isArray(app.providers) ? app.providers : [];
    const meta = record(claims.user_metadata);
    const name = [meta.full_name, meta.name].find(
      (value): value is string =>
        typeof value === 'string' && value.trim().length > 0,
    );

    return {
      sub: claims.sub,
      email,
      displayName: name?.trim() ?? email,
      viaGoogle: app.provider === 'google' || providers.includes('google'),
    };
  }

  private async readClaims(token: string): Promise<JWTPayload> {
    const options: JWTVerifyOptions = {
      issuer: this.issuer,
      audience: 'authenticated',
    };
    try {
      const { payload } = this.secret
        ? await jwtVerify(token, this.secret, {
            ...options,
            algorithms: ['HS256'],
          })
        : await jwtVerify(token, this.jwks, {
            ...options,
            algorithms: ['ES256', 'RS256'],
          });
      return payload;
    } catch {
      throw new UnauthorizedException(EXPIRED);
    }
  }
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
