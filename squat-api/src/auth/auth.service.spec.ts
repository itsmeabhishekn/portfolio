import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { mockFn } from '../testing/mock-fn.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuthService, DEMO_GOOGLE_SUB } from './auth.service.js';
import {
  GoogleIdentityVerifier,
  type GoogleIdentity,
} from './google-identity.service.js';
import { SessionTokenService } from './session-token.service.js';

const identity: GoogleIdentity = {
  sub: 'google-sub-1',
  email: 'lifter@example.test',
  displayName: 'Lifter One',
};

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

describe('AuthService', () => {
  const prisma = {
    user: {
      findUnique: mockFn(),
      create: mockFn(),
      update: mockFn(),
    },
  };
  const google = { verify: mockFn() };
  const tokens = { issue: mockFn(), readUserId: mockFn() };
  const settings: Record<string, unknown> = {};
  const config = { get: (key: string) => settings[key] };

  let service: AuthService;

  beforeEach(async () => {
    jest.resetAllMocks();
    delete settings.DEMO_ENABLED;
    google.verify.mockResolvedValue(identity as never);
    tokens.issue.mockResolvedValue('session-token' as never);

    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: GoogleIdentityVerifier, useValue: google },
        { provide: SessionTokenService, useValue: tokens },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  it('creates a user on first sign-in and does not invent a program', async () => {
    prisma.user.findUnique.mockResolvedValue(null as never);
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      email: identity.email,
      displayName: identity.displayName,
    } as never);

    const result = await service.signInWithGoogle('credential');

    expect(result.token).toBe('session-token');
    expect(result.user.id).toBe('user-1');
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          googleSub: identity.sub,
          email: identity.email,
          displayName: identity.displayName,
        },
      }),
    );
  });

  it('matches an existing user by Google sub without creating a duplicate', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: identity.email,
      displayName: identity.displayName,
    } as never);

    const result = await service.signInWithGoogle('credential');

    expect(result.user.id).toBe('user-1');
    expect(prisma.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { googleSub: identity.sub } }),
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('refreshes a changed email from the verified Google profile', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'old@example.test',
      displayName: 'Old Name',
    } as never);
    prisma.user.update.mockResolvedValue({
      id: 'user-1',
      email: identity.email,
      displayName: identity.displayName,
    } as never);

    const result = await service.signInWithGoogle('credential');

    expect(result.user.email).toBe(identity.email);
    expect(prisma.user.update).toHaveBeenCalled();
  });

  it('keeps the stored profile when the new email belongs to another account', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'old@example.test',
      displayName: 'Old Name',
    } as never);
    prisma.user.update.mockRejectedValue(uniqueViolation() as never);

    const result = await service.signInWithGoogle('credential');

    expect(result.user.email).toBe('old@example.test');
  });

  it('resolves the winner when two first sign-ins race', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(null as never)
      .mockResolvedValueOnce({
        id: 'user-winner',
        email: identity.email,
        displayName: identity.displayName,
      } as never);
    prisma.user.create.mockRejectedValue(uniqueViolation() as never);

    const result = await service.signInWithGoogle('credential');

    expect(result.user.id).toBe('user-winner');
  });

  it('rejects sign-in when the email is taken by a different identity', async () => {
    prisma.user.findUnique.mockResolvedValue(null as never);
    prisma.user.create.mockRejectedValue(uniqueViolation() as never);

    await expect(service.signInWithGoogle('credential')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('never reaches the database when Google rejects the credential', async () => {
    google.verify.mockRejectedValue(
      new UnauthorizedException('Google sign-in could not be verified.') as never,
    );

    await expect(service.signInWithGoogle('bad')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a session for a user that no longer exists', async () => {
    prisma.user.findUnique.mockResolvedValue(null as never);

    await expect(service.loadUser('user-gone')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('marks a Google session as a full, writable session', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: identity.email,
      displayName: identity.displayName,
    } as never);

    const result = await service.signInWithGoogle('credential');

    expect(result.user.readOnly).toBe(false);
    expect(tokens.issue).toHaveBeenCalledWith('user-1');
  });

  describe('signInAsDemo', () => {
    const demoUser = {
      id: 'demo-1',
      email: 'demo@abhishekn.dev',
      displayName: 'Demo Athlete',
    };

    it('is unavailable unless DEMO_ENABLED is on', async () => {
      await expect(service.signInAsDemo()).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('is unavailable when the demo account has not been seeded', async () => {
      settings.DEMO_ENABLED = true;
      prisma.user.findUnique.mockResolvedValue(null as never);

      await expect(service.signInAsDemo()).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('issues a demo-scoped token for the seeded demo account', async () => {
      settings.DEMO_ENABLED = true;
      prisma.user.findUnique.mockResolvedValue(demoUser as never);

      const result = await service.signInAsDemo();

      expect(prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { googleSub: DEMO_GOOGLE_SUB } }),
      );
      expect(tokens.issue).toHaveBeenCalledWith('demo-1', 'demo');
      expect(result).toEqual({
        token: 'session-token',
        user: { ...demoUser, readOnly: true },
      });
    });
  });
});
