import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { mockFn } from '../testing/mock-fn.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuthService, DEMO_AUTH_SUBJECT } from './auth.service.js';
import { SessionTokenService } from './session-token.service.js';
import type { SupabaseIdentity } from './supabase-identity.service.js';

const identity: SupabaseIdentity = {
  sub: '7d0f6a2e-3c4b-4f1e-9a8d-2b5c6e7f8a90',
  email: 'lifter@example.test',
  displayName: 'Lifter One',
  viaGoogle: true,
};

const stored = {
  id: 'user-1',
  email: identity.email,
  displayName: identity.displayName,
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
      updateMany: mockFn(),
    },
  };
  const tokens = { issueDemo: mockFn() };
  const settings: Record<string, unknown> = {};
  const config = { get: (key: string) => settings[key] };

  let service: AuthService;

  beforeEach(async () => {
    jest.resetAllMocks();
    delete settings.DEMO_ENABLED;
    tokens.issueDemo.mockResolvedValue('demo-token' as never);

    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: SessionTokenService, useValue: tokens },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  describe('resolveUser', () => {
    it('creates a user on first use and does not invent a program', async () => {
      prisma.user.findUnique.mockResolvedValue(null as never);
      prisma.user.create.mockResolvedValue(stored as never);

      const user = await service.resolveUser(identity);

      expect(user.id).toBe('user-1');
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            authSubject: identity.sub,
            email: identity.email,
            displayName: identity.displayName,
          },
        }),
      );
    });

    it('matches an existing user by Supabase id without writing', async () => {
      prisma.user.findUnique.mockResolvedValue(stored as never);

      const user = await service.resolveUser(identity);

      expect(user).toEqual(stored);
      expect(prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { authSubject: identity.sub } }),
      );
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refreshes a changed email and name', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'old@example.test',
        displayName: 'Old Name',
      } as never);
      prisma.user.update.mockResolvedValue(stored as never);

      const user = await service.resolveUser(identity);

      expect(user.email).toBe(identity.email);
      expect(prisma.user.update).toHaveBeenCalled();
    });

    it('keeps the stored profile when the new email belongs to another account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'old@example.test',
        displayName: 'Old Name',
      } as never);
      prisma.user.update.mockRejectedValue(uniqueViolation() as never);

      const user = await service.resolveUser(identity);

      expect(user.email).toBe('old@example.test');
    });

    it('resolves the winner when two first requests race', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(null as never)
        .mockResolvedValueOnce({ ...stored, id: 'user-winner' } as never);
      prisma.user.create.mockRejectedValue(uniqueViolation() as never);

      const user = await service.resolveUser(identity);

      expect(user.id).toBe('user-winner');
    });

    it('claims a Google-era row with the same email', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(null as never)
        .mockResolvedValueOnce(null as never)
        .mockResolvedValueOnce({
          id: 'user-old',
          email: identity.email,
          displayName: 'Old Name',
          authSubject: '108234567890123456789',
        } as never);
      prisma.user.create.mockRejectedValue(uniqueViolation() as never);
      prisma.user.updateMany.mockResolvedValue({ count: 1 } as never);

      const user = await service.resolveUser(identity);

      expect(user).toEqual({ ...stored, id: 'user-old' });
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'user-old', authSubject: '108234567890123456789' },
        data: { authSubject: identity.sub, displayName: identity.displayName },
      });
    });

    it('never claims a row for a login that did not come from Google', async () => {
      prisma.user.findUnique.mockResolvedValue(null as never);
      prisma.user.create.mockRejectedValue(uniqueViolation() as never);

      await expect(
        service.resolveUser({ ...identity, viaGoogle: false }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('never claims a row that already belongs to another Supabase user', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(null as never)
        .mockResolvedValueOnce(null as never)
        .mockResolvedValueOnce({
          id: 'user-other',
          email: identity.email,
          displayName: 'Someone',
          authSubject: '0c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e',
        } as never);
      prisma.user.create.mockRejectedValue(uniqueViolation() as never);

      await expect(service.resolveUser(identity)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });
  });

  it('rejects a demo session for a user that no longer exists', async () => {
    prisma.user.findUnique.mockResolvedValue(null as never);

    await expect(service.loadUser('user-gone')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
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
      prisma.user.findUnique.mockResolvedValue({
        ...demoUser,
        weightUnit: 'LB',
      } as never);

      const result = await service.signInAsDemo();

      expect(prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { authSubject: DEMO_AUTH_SUBJECT } }),
      );
      expect(tokens.issueDemo).toHaveBeenCalledWith('demo-1');
      expect(result).toEqual({
        token: 'demo-token',
        user: { ...demoUser, readOnly: true, weightUnit: 'lb' },
      });
    });
  });
});
