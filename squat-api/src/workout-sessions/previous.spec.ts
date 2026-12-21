import { describe, expect, it } from '@jest/globals';
import { Prisma } from '@prisma/client';
import { mockFn } from '../testing/mock-fn.js';
import type { PrismaService } from '../database/prisma.service.js';
import { loadPrevious } from './previous.js';

describe('loadPrevious', () => {
  it('returns the last logged sets per lift and null for a lift never done', async () => {
    const findFirst = mockFn();
    findFirst.mockImplementation((args: unknown) => {
      const { where } = args as { where: { exerciseId: string } };
      return Promise.resolve(
        where.exerciseId === 'squat'
          ? {
              note: 'Belt from set 2',
              session: { completedAt: new Date('2026-12-15T10:00:00.000Z') },
              sets: [
                { weightKg: new Prisma.Decimal('60'), reps: 5, rpe: null, type: 'WARMUP' },
                { weightKg: new Prisma.Decimal('100'), reps: 5, rpe: new Prisma.Decimal('8.5'), type: 'WORKING' },
                { weightKg: new Prisma.Decimal('100'), reps: 5, rpe: null, type: 'WORKING' },
              ],
            }
          : null,
      );
    });
    const db = { sessionExercise: { findFirst } } as unknown as PrismaService;

    const result = await loadPrevious(
      db,
      'user-1',
      ['squat', 'row', 'squat'],
      new Date('2026-12-21T09:00:00.000Z'),
    );

    expect(findFirst).toHaveBeenCalledTimes(2);
    expect(result.get('squat')).toEqual({
      date: '2026-12-15T10:00:00.000Z',
      sets: [
        { weightKg: 60, reps: 5, rpe: null, type: 'warmup' },
        { weightKg: 100, reps: 5, rpe: 8.5, type: 'working' },
        { weightKg: 100, reps: 5, rpe: null, type: 'working' },
      ],
      note: 'Belt from set 2',
    });
    expect(result.get('row')).toBeNull();
  });

  it('only looks at the lifter\'s workouts finished before this one started', async () => {
    const findFirst = mockFn();
    findFirst.mockResolvedValue(null);
    const db = { sessionExercise: { findFirst } } as unknown as PrismaService;
    const before = new Date('2026-12-21T09:00:00.000Z');

    await loadPrevious(db, 'user-1', ['squat'], before);

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          session: { userId: 'user-1', status: 'COMPLETED', completedAt: { lt: before } },
        }),
      }),
    );
  });
});
