import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import type { WorkoutSessionResponseDto } from './dto/session-response.dto.js';
import type { SetType } from '@prisma/client';
import {
  FREESTYLE_DEFAULTS,
  MAX_SETS_PER_LIFT,
  lastLoggedWeights,
  weightForSet,
} from './freestyle.js';
import { WorkoutSessionsService } from './workout-sessions.service.js';

const MAX_LIFTS = 30;

/**
 * Sessions built lift by lift, outside the program. Only these can gain or
 * lose lifts and sets; a program day keeps its planned shape.
 */
@Injectable()
export class FreestyleSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: WorkoutSessionsService,
  ) {}

  async startOrResume(
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto> {
    const existing = await this.findOpen(currentUserId);
    if (existing) {
      return this.sessions.getById(existing.id, currentUserId);
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        // One open session per user. The client confirms this first.
        await tx.workoutSession.updateMany({
          where: {
            userId: currentUserId,
            status: 'IN_PROGRESS',
            workoutId: { not: null },
          },
          data: { status: 'ABANDONED' },
        });
        return tx.workoutSession.create({
          data: {
            userId: currentUserId,
            status: 'IN_PROGRESS',
            startedAt: new Date(),
          },
          select: { id: true },
        });
      });
      return this.sessions.getById(created.id, currentUserId);
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Lost a race with another start. Resume it if it is freestyle too.
        const winner = await this.findOpen(currentUserId);
        if (winner) {
          return this.sessions.getById(winner.id, currentUserId);
        }
        throw new ConflictException(
          'Another workout was started at the same time. Reload and try again.',
        );
      }
      throw error;
    }
  }

  async addExercises(
    sessionId: string,
    currentUserId: string,
    exerciseIds: readonly string[],
  ): Promise<WorkoutSessionResponseDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockSession(tx, sessionId, currentUserId);

      const known = await tx.exercise.count({
        where: { id: { in: [...exerciseIds] } },
      });
      if (known !== exerciseIds.length) {
        throw new NotFoundException('Exercise not found');
      }

      const current = await tx.sessionExercise.findMany({
        where: { sessionId },
        select: { exerciseId: true, order: true },
      });
      if (current.some((item) => exerciseIds.includes(item.exerciseId))) {
        throw new ConflictException('That lift is already in this workout');
      }
      if (current.length + exerciseIds.length > MAX_LIFTS) {
        throw new BadRequestException(
          `A workout can have at most ${MAX_LIFTS} lifts`,
        );
      }

      let order = Math.max(0, ...current.map((item) => item.order));
      for (const exerciseId of exerciseIds) {
        order += 1;
        const weights = await lastLoggedWeights(tx, currentUserId, exerciseId);
        await tx.sessionExercise.create({
          data: {
            sessionId,
            exerciseId,
            order,
            sets: {
              create: Array.from(
                { length: FREESTYLE_DEFAULTS.sets },
                (_, index) => ({
                  setNumber: index + 1,
                  weightKg: weightForSet(weights, index),
                }),
              ),
            },
          },
        });
      }
    });
    return this.sessions.getById(sessionId, currentUserId);
  }

  async removeExercise(
    sessionId: string,
    sessionExerciseId: string,
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockSession(tx, sessionId, currentUserId);
      const { count } = await tx.sessionExercise.deleteMany({
        where: {
          id: sessionExerciseId,
          sessionId,
          sets: { none: { completedAt: { not: null } } },
        },
      });
      if (count === 0) {
        const exists = await tx.sessionExercise.count({
          where: { id: sessionExerciseId, sessionId },
        });
        if (exists === 0) {
          throw new NotFoundException('Exercise not found');
        }
        throw new ConflictException(
          'Sets are already logged for this lift, so it can no longer be removed',
        );
      }
    });
    return this.sessions.getById(sessionId, currentUserId);
  }

  async addSet(
    sessionId: string,
    sessionExerciseId: string,
    currentUserId: string,
    type: SetType = 'WORKING',
  ): Promise<WorkoutSessionResponseDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockSession(tx, sessionId, currentUserId);
      const lift = await tx.sessionExercise.findFirst({
        where: { id: sessionExerciseId, sessionId },
        include: { sets: { orderBy: { setNumber: 'asc' } } },
      });
      if (!lift) {
        throw new NotFoundException('Exercise not found');
      }
      if (lift.sets.length >= MAX_SETS_PER_LIFT) {
        throw new BadRequestException(
          `A lift can have at most ${MAX_SETS_PER_LIFT} sets`,
        );
      }
      const last = lift.sets.at(-1);
      await tx.set.create({
        data: {
          sessionExerciseId: lift.id,
          setNumber: (last?.setNumber ?? 0) + 1,
          weightKg: last?.weightKg ?? null,
          type,
        },
      });
    });
    return this.sessions.getById(sessionId, currentUserId);
  }

  async removeSet(
    sessionId: string,
    setId: string,
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockSession(tx, sessionId, currentUserId);
      const target = await tx.set.findFirst({
        where: { id: setId, sessionExercise: { sessionId } },
      });
      if (!target) {
        throw new NotFoundException('Set not found');
      }
      // Warm-ups don't count: a lift keeps at least one working set.
      const siblings = await tx.set.count({
        where: {
          sessionExerciseId: target.sessionExerciseId,
          type: { not: 'WARMUP' },
        },
      });
      if (target.type !== 'WARMUP' && siblings <= 1) {
        throw new ConflictException(
          'A lift needs at least one set. Remove the lift instead',
        );
      }
      const { count } = await tx.set.deleteMany({
        where: { id: target.id, completedAt: null },
      });
      if (count === 0) {
        throw new ConflictException('A logged set cannot be removed');
      }
      // Close the gap one row at a time, in order: (lift, set number) is unique.
      const later = await tx.set.findMany({
        where: {
          sessionExerciseId: target.sessionExerciseId,
          setNumber: { gt: target.setNumber },
        },
        orderBy: { setNumber: 'asc' },
        select: { id: true, setNumber: true },
      });
      for (const set of later) {
        await tx.set.update({
          where: { id: set.id },
          data: { setNumber: set.setNumber - 1 },
        });
      }
    });
    return this.sessions.getById(sessionId, currentUserId);
  }

  private findOpen(currentUserId: string): Promise<{ id: string } | null> {
    return this.prisma.workoutSession.findFirst({
      where: { userId: currentUserId, status: 'IN_PROGRESS', workoutId: null },
      select: { id: true },
    });
  }

  /**
   * Checks the session can be edited. The write takes a row lock, so two quick
   * taps cannot both claim the same lift order or set number.
   */
  private async lockSession(
    tx: Prisma.TransactionClient,
    sessionId: string,
    currentUserId: string,
  ): Promise<void> {
    const { count } = await tx.workoutSession.updateMany({
      where: {
        id: sessionId,
        userId: currentUserId,
        status: 'IN_PROGRESS',
        workoutId: null,
      },
      data: { updatedAt: new Date() },
    });
    if (count > 0) {
      return;
    }
    const session = await tx.workoutSession.findFirst({
      where: { id: sessionId, userId: currentUserId },
      select: { status: true },
    });
    if (!session) {
      throw new NotFoundException('Workout session not found');
    }
    throw new ConflictException(
      session.status === 'IN_PROGRESS'
        ? 'Only a freestyle workout can be changed this way'
        : 'Workout session is not in progress',
    );
  }
}
