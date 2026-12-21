import type { Prisma } from '@prisma/client';
import { decimalToNumber, toApiSetType } from '../common/domain-map.js';
import type { PrismaService } from '../database/prisma.service.js';
import type { PreviousPerformanceDto } from './dto/session-response.dto.js';

type Db = Prisma.TransactionClient | PrismaService;

/**
 * What the lifter did the last time they did each lift, from workouts finished
 * before this one started. One small query per distinct lift, run together: it
 * is exact, where one query over everything could be crowded out by the lifts
 * done most often.
 */
export async function loadPrevious(
  db: Db,
  userId: string,
  exerciseIds: readonly string[],
  before: Date,
): Promise<Map<string, PreviousPerformanceDto | null>> {
  const ids = [...new Set(exerciseIds)];
  const found = await Promise.all(
    ids.map(async (exerciseId) => {
      const last = await db.sessionExercise.findFirst({
        where: {
          exerciseId,
          session: { userId, status: 'COMPLETED', completedAt: { lt: before } },
          sets: { some: { completedAt: { not: null } } },
        },
        orderBy: { session: { completedAt: 'desc' } },
        select: {
          note: true,
          session: { select: { completedAt: true } },
          sets: {
            where: { completedAt: { not: null } },
            orderBy: { setNumber: 'asc' },
            select: { weightKg: true, reps: true, rpe: true, type: true },
          },
        },
      });
      const date = last?.session.completedAt;
      const previous: PreviousPerformanceDto | null =
        last && date
          ? {
              date: date.toISOString(),
              sets: last.sets.map((set) => ({
                weightKg: decimalToNumber(set.weightKg),
                reps: set.reps,
                rpe: decimalToNumber(set.rpe),
                type: toApiSetType(set.type),
              })),
              note: last.note ?? null,
            }
          : null;
      return [exerciseId, previous] as const;
    }),
  );
  return new Map(found);
}
