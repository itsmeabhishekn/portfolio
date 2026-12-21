import type { Exercise, Prisma, SessionExercise, Set } from '@prisma/client';
import { decimalToNumber } from '../common/domain-map.js';
import type { PrismaService } from '../database/prisma.service.js';
import type { WorkoutExerciseResponseDto } from '../workouts/dto/workout-response.dto.js';
import { toExerciseDto } from '../workouts/workout.mapper.js';

/** Most sets one lift can have, warm-ups included. */
export const MAX_SETS_PER_LIFT = 20;

/** Freestyle sessions have no workout row to take a name from. */
export const FREESTYLE_NAME = 'Freestyle workout';

export const FREESTYLE_DEFAULTS = {
  sets: 3,
  repMin: 8,
  repMax: 12,
  restSeconds: 90,
} as const;

/** Clients always get a prescription; a freestyle lift gets the defaults. */
export function freestylePrescription(
  item: SessionExercise & { exercise: Exercise; sets: readonly Set[] },
): WorkoutExerciseResponseDto {
  return {
    id: item.id,
    order: item.order,
    targetSets: item.sets.length,
    repMin: FREESTYLE_DEFAULTS.repMin,
    repMax: FREESTYLE_DEFAULTS.repMax,
    targetWeightKg: null,
    restSeconds: FREESTYLE_DEFAULTS.restSeconds,
    exercise: toExerciseDto(item.exercise),
  };
}

/** Working weights logged the last time this lift was done, in set order. */
export async function lastLoggedWeights(
  db: Prisma.TransactionClient | PrismaService,
  userId: string,
  exerciseId: string,
): Promise<(number | null)[]> {
  const last = await db.sessionExercise.findFirst({
    where: {
      exerciseId,
      session: { userId, status: 'COMPLETED' },
      sets: { some: { completedAt: { not: null }, type: { not: 'WARMUP' } } },
    },
    orderBy: { session: { completedAt: 'desc' } },
    select: {
      sets: {
        where: { completedAt: { not: null }, type: { not: 'WARMUP' } },
        orderBy: { setNumber: 'asc' },
        select: { weightKg: true },
      },
    },
  });
  return last?.sets.map((set) => decimalToNumber(set.weightKg)) ?? [];
}

/** Matches sets by position; extra sets repeat the last known weight. */
export function weightForSet(
  weights: readonly (number | null)[],
  index: number,
): number | null {
  return weights[index] ?? weights.at(-1) ?? null;
}
