import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../current-user/authenticated-user.js';
import {
  fromApiWeightUnit,
  toApiWeightUnit,
  type ApiWeightUnit,
} from '../common/domain-map.js';
import { PrismaService } from '../database/prisma.service.js';
import { DEMO_AUTH_SUBJECT } from './demo-account.js';
import { SessionTokenService } from './session-token.service.js';
import type { SupabaseIdentity } from './supabase-identity.service.js';

const userFields = {
  id: true,
  email: true,
  displayName: true,
} satisfies Prisma.UserSelect;

export { DEMO_AUTH_SUBJECT };

/** Google subjects are numeric strings; Supabase user ids are UUIDs. */
const GOOGLE_SUBJECT = /^\d+$/;

export type SessionUser = AuthenticatedUser & {
  readOnly: boolean;
  weightUnit: ApiWeightUnit;
};

export interface SignInResult {
  token: string;
  user: SessionUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: SessionTokenService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Issues a short, read-only session for the seeded demo account. Off unless
   * DEMO_ENABLED=true, and answers 404 (not 403) when off or unseeded so the
   * endpoint reveals nothing about the deployment.
   */
  async signInAsDemo(): Promise<SignInResult> {
    if (this.config.get<boolean>('DEMO_ENABLED') !== true) {
      throw new NotFoundException('The demo is not available.');
    }

    const user = await this.prisma.user.findUnique({
      where: { authSubject: DEMO_AUTH_SUBJECT },
      select: { ...userFields, weightUnit: true },
    });
    if (!user) {
      throw new NotFoundException('The demo is not available.');
    }

    return {
      token: await this.tokens.issueDemo(user.id),
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        readOnly: true,
        weightUnit: toApiWeightUnit(user.weightUnit),
      },
    };
  }

  async weightUnit(userId: string): Promise<ApiWeightUnit> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { weightUnit: true },
    });
    return toApiWeightUnit(row?.weightUnit ?? 'KG');
  }

  async setWeightUnit(userId: string, unit: ApiWeightUnit): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { weightUnit: fromApiWeightUnit(unit) },
    });
  }

  async loadUser(userId: string): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: userFields,
    });

    if (!user) {
      throw new UnauthorizedException('Authentication required.');
    }

    return user;
  }

  /**
   * The Squat user for a verified Supabase identity, created on first use.
   * Runs on every request, so a changed name or email shows up straight away.
   */
  async resolveUser(identity: SupabaseIdentity): Promise<AuthenticatedUser> {
    const existing = await this.prisma.user.findUnique({
      where: { authSubject: identity.sub },
      select: userFields,
    });

    if (existing) {
      return this.refreshProfile(existing, identity);
    }

    try {
      return await this.createUser(identity);
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        // Either two first requests raced, or the email already belongs to
        // another row. Re-reading by subject distinguishes them.
        const raced = await this.prisma.user.findUnique({
          where: { authSubject: identity.sub },
          select: userFields,
        });
        if (raced) {
          return raced;
        }
        const claimed = await this.claimGoogleEraUser(identity);
        if (claimed) {
          return claimed;
        }
        throw new UnauthorizedException(
          'That email address is already linked to another account.',
        );
      }
      throw error;
    }
  }

  /**
   * Hands a row from the Google sign-in era to its owner's Supabase identity.
   * Only when Supabase says the login came from Google, so Google has verified
   * the email; any other provider could claim an address it does not own.
   */
  private async claimGoogleEraUser(
    identity: SupabaseIdentity,
  ): Promise<AuthenticatedUser | null> {
    if (!identity.viaGoogle) {
      return null;
    }
    const legacy = await this.prisma.user.findUnique({
      where: { email: identity.email },
      select: { ...userFields, authSubject: true },
    });
    if (!legacy || !GOOGLE_SUBJECT.test(legacy.authSubject)) {
      return null;
    }

    // Conditional on the old subject, so two racing claims cannot both win.
    const { count } = await this.prisma.user.updateMany({
      where: { id: legacy.id, authSubject: legacy.authSubject },
      data: { authSubject: identity.sub, displayName: identity.displayName },
    });
    if (count === 0) {
      return this.prisma.user.findUnique({
        where: { authSubject: identity.sub },
        select: userFields,
      });
    }
    return {
      id: legacy.id,
      email: legacy.email,
      displayName: identity.displayName,
    };
  }

  private async createUser(
    identity: SupabaseIdentity,
  ): Promise<AuthenticatedUser> {
    return this.prisma.user.create({
      data: {
        authSubject: identity.sub,
        email: identity.email,
        displayName: identity.displayName,
      },
      select: userFields,
    });
  }

  private async refreshProfile(
    user: AuthenticatedUser,
    identity: SupabaseIdentity,
  ): Promise<AuthenticatedUser> {
    if (
      user.email === identity.email &&
      user.displayName === identity.displayName
    ) {
      return user;
    }

    try {
      return await this.prisma.user.update({
        where: { id: user.id },
        data: { email: identity.email, displayName: identity.displayName },
        select: userFields,
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        // Another account already holds the new address. Linking by email would be
        // an account-takeover path, so the stored profile simply stays as it is.
        return user;
      }
      throw error;
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
