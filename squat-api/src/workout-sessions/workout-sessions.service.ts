import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { decimalToNumber, fromApiSetType } from '../common/domain-map.js';
import { resolveClientTime } from './client-time.js';
import { PrismaService } from '../database/prisma.service.js';
import { WorkoutsService } from '../workouts/workouts.service.js';
import type { UpdateSetDto } from './dto/update-set.dto.js';
import type { UpdateSessionExerciseDto } from './dto/update-session-exercise.dto.js';
import type { WorkoutSessionResponseDto } from './dto/session-response.dto.js';
import {
  MAX_SETS_PER_LIFT,
  lastLoggedWeights,
  weightForSet,
} from './freestyle.js';
import { loadPrevious } from './previous.js';
import { canResume } from './resume.js';
import { toSessionDto } from './session.mapper.js';

/** Larger than any set number, for moving sets out of the way. */
const RENUMBER_OFFSET = 1000;

/** Notes are trimmed; an empty one is no note. */
function cleanNote(note: string | null): string | null {
  const trimmed = note?.trim() ?? '';
  return trimmed.length === 0 ? null : trimmed;
}

const sessionInclude = {
  workout: true,
  exercises: {
    orderBy: { order: 'asc' as const },
    include: {
      exercise: true,
      workoutExercise: { include: { exercise: true } },
      sets: { orderBy: { setNumber: 'asc' as const } },
    },
  },
} satisfies Prisma.WorkoutSessionInclude;

@Injectable()
export class WorkoutSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => WorkoutsService))
    private readonly workouts: WorkoutsService,
  ) {}

  async getById(
    sessionId: string,
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto> {
    const session = await this.prisma.workoutSession.findFirst({
      where: { id: sessionId, userId: currentUserId },
      include: sessionInclude,
    });

    if (!session) {
      throw new NotFoundException('Workout session not found');
    }

    // Only an open workout is being logged, so only it needs last time's numbers.
    if (session.status !== 'IN_PROGRESS') {
      return toSessionDto(session);
    }
    const previous = await loadPrevious(
      this.prisma,
      currentUserId,
      session.exercises.map((item) => item.exerciseId),
      session.startedAt,
    );
    return toSessionDto(session, previous);
  }

  async getInProgress(
    workoutId: string,
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto> {
    await this.workouts.assertOwned(workoutId, currentUserId);

    const session = await this.prisma.workoutSession.findFirst({
      where: {
        userId: currentUserId,
        workoutId,
        status: 'IN_PROGRESS',
      },
      include: sessionInclude,
    });

    if (!session) {
      throw new NotFoundException('No in-progress session');
    }

    return toSessionDto(session);
  }

  async getOpen(currentUserId: string): Promise<WorkoutSessionResponseDto> {
    const session = await this.prisma.workoutSession.findFirst({
      where: { userId: currentUserId, status: 'IN_PROGRESS' },
      include: sessionInclude,
    });

    if (!session) {
      throw new NotFoundException('No in-progress session');
    }

    return toSessionDto(session);
  }

  /** Reopens a workout finished a short while ago, with every set intact. */
  async resume(
    sessionId: string,
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const session = await tx.workoutSession.findFirst({
          where: { id: sessionId, userId: currentUserId },
        });
        if (!session) {
          throw new NotFoundException('Workout session not found');
        }
        if (session.status === 'IN_PROGRESS') {
          return;
        }
        if (session.status !== 'COMPLETED' || session.completedAt === null) {
          throw new ConflictException('A discarded workout cannot be resumed');
        }
        const now = new Date();
        if (!canResume(session.completedAt, now)) {
          throw new ConflictException(
            'This workout was finished too long ago to resume',
          );
        }

        // One open session per user. The client confirms this first.
        await tx.workoutSession.updateMany({
          where: { userId: currentUserId, status: 'IN_PROGRESS' },
          data: { status: 'ABANDONED' },
        });
        // The start moves by the length of the break, so the break does not
        // count towards the workout's duration.
        const breakMs = now.getTime() - session.completedAt.getTime();
        const { count } = await tx.workoutSession.updateMany({
          where: { id: session.id, status: 'COMPLETED' },
          data: {
            status: 'IN_PROGRESS',
            completedAt: null,
            startedAt: new Date(session.startedAt.getTime() + breakMs),
          },
        });
        // Zero means a second tap got here first and already resumed it.
        if (count > 0 && session.workoutId !== null) {
          await this.workouts.rewindAfterResume(
            tx,
            currentUserId,
            session.workoutId,
          );
        }
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Another workout was started at the same time. Reload and try again.',
        );
      }
      throw error;
    }
    return this.getById(sessionId, currentUserId);
  }

  /** Ends an open session without saving it to history. */
  async discard(
    sessionId: string,
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto> {
    const { count } = await this.prisma.workoutSession.updateMany({
      where: { id: sessionId, userId: currentUserId, status: 'IN_PROGRESS' },
      data: { status: 'ABANDONED' },
    });
    const session = await this.getById(sessionId, currentUserId);
    if (count === 0 && session.status === 'completed') {
      throw new ConflictException('This workout is already finished');
    }
    return session;
  }

  async startOrResume(
    workoutId: string,
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto> {
    await this.workouts.assertOwned(workoutId, currentUserId);

    const existing = await this.prisma.workoutSession.findFirst({
      where: {
        userId: currentUserId,
        workoutId,
        status: 'IN_PROGRESS',
      },
      include: sessionInclude,
    });

    if (existing) {
      return toSessionDto(existing);
    }

    try {
      const sessionId = await this.createSessionTransaction(
        workoutId,
        currentUserId,
      );
      return this.getById(sessionId, currentUserId);
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Lost a race with another start. Resume it if it is this workout.
        try {
          return await this.getInProgress(workoutId, currentUserId);
        } catch {
          throw new ConflictException(
            'Another workout was started at the same time. Reload and try again.',
          );
        }
      }
      throw error;
    }
  }

  async updateSet(
    sessionId: string,
    setId: string,
    currentUserId: string,
    dto: UpdateSetDto,
  ): Promise<WorkoutSessionResponseDto> {
    const row = await this.prisma.set.findFirst({
      where: {
        id: setId,
        sessionExercise: {
          sessionId,
          session: { userId: currentUserId },
        },
      },
      include: {
        sessionExercise: { include: { session: true } },
      },
    });

    if (!row) {
      throw new NotFoundException('Set not found');
    }

    if (row.sessionExercise.session.status !== 'IN_PROGRESS') {
      throw new ConflictException('Workout session is not in progress');
    }

    if (row.sessionExercise.skippedAt) {
      throw new ConflictException('This lift was skipped');
    }

    const nextWeight =
      dto.weightKg !== undefined ? dto.weightKg : decimalToNumber(row.weightKg);
    const nextReps = dto.reps !== undefined ? dto.reps : row.reps;

    if (dto.completed === true && (nextWeight === null || nextReps === null)) {
      throw new BadRequestException(
        'Weight and reps are required to complete a set',
      );
    }

    await this.prisma.set.update({
      where: { id: row.id },
      data: {
        ...(dto.weightKg !== undefined ? { weightKg: dto.weightKg } : {}),
        ...(dto.reps !== undefined ? { reps: dto.reps } : {}),
        ...(dto.rpe !== undefined ? { rpe: dto.rpe } : {}),
        ...(dto.type !== undefined ? { type: fromApiSetType(dto.type) } : {}),
        ...(dto.completed === true
          ? {
              completedAt:
                row.completedAt ??
                resolveClientTime(
                  dto.completedAt,
                  new Date(),
                  row.sessionExercise.session.startedAt,
                ),
            }
          : {}),
        ...(dto.completed === false ? { completedAt: null } : {}),
      },
    });

    return this.getById(sessionId, currentUserId);
  }

  async updateExercise(
    sessionId: string,
    sessionExerciseId: string,
    currentUserId: string,
    dto: UpdateSessionExerciseDto,
  ): Promise<WorkoutSessionResponseDto> {
    if (
      dto.skipped === undefined &&
      dto.exerciseId === undefined &&
      dto.note === undefined
    ) {
      throw new BadRequestException('Provide skipped, exerciseId or note');
    }

    const row = await this.prisma.sessionExercise.findFirst({
      where: {
        id: sessionExerciseId,
        sessionId,
        session: { userId: currentUserId },
      },
      include: { session: true },
    });

    if (!row) {
      throw new NotFoundException('Exercise not found');
    }

    // A note can be written during the workout or afterwards.
    if (dto.note !== undefined) {
      await this.prisma.sessionExercise.update({
        where: { id: row.id },
        data: { note: cleanNote(dto.note) },
      });
      if (dto.skipped === undefined && dto.exerciseId === undefined) {
        return this.getById(sessionId, currentUserId);
      }
    }

    if (row.session.status !== 'IN_PROGRESS') {
      throw new ConflictException('Workout session is not in progress');
    }

    const isFreestyle = row.session.workoutId === null;
    const swapped =
      dto.exerciseId !== undefined && dto.exerciseId !== row.exerciseId;

    if (swapped) {
      // Logged sets belong to the lift that was performed; relabelling them
      // would credit that work to a different exercise.
      const logged = await this.prisma.set.count({
        where: { sessionExerciseId: row.id, completedAt: { not: null } },
      });
      if (logged > 0) {
        throw new ConflictException(
          'Sets are already logged for this lift, so it can no longer be replaced',
        );
      }
      const exercise = await this.prisma.exercise.findUnique({
        where: { id: dto.exerciseId },
        select: { id: true },
      });
      if (!exercise) {
        throw new NotFoundException('Exercise not found');
      }
      if (isFreestyle) {
        const duplicate = await this.prisma.sessionExercise.count({
          where: { sessionId, exerciseId: dto.exerciseId },
        });
        if (duplicate > 0) {
          throw new ConflictException('That lift is already in this workout');
        }
      }
    }

    await this.prisma.sessionExercise.update({
      where: { id: row.id },
      data: {
        ...(dto.exerciseId !== undefined ? { exerciseId: dto.exerciseId } : {}),
        ...(dto.exerciseId !== undefined && dto.skipped === undefined
          ? { skippedAt: null }
          : {}),
        ...(dto.skipped === true
          ? { skippedAt: row.skippedAt ?? new Date() }
          : {}),
        ...(dto.skipped === false ? { skippedAt: null } : {}),
      },
    });

    if (swapped && isFreestyle && dto.exerciseId !== undefined) {
      // Freestyle weights come from the lift's own history, so they change
      // with the lift. A program day keeps its planned weight.
      const weights = await lastLoggedWeights(
        this.prisma,
        currentUserId,
        dto.exerciseId,
      );
      const sets = await this.prisma.set.findMany({
        where: {
          sessionExerciseId: row.id,
          completedAt: null,
          type: { not: 'WARMUP' },
        },
        orderBy: { setNumber: 'asc' },
      });
      for (const [index, set] of sets.entries()) {
        await this.prisma.set.update({
          where: { id: set.id },
          data: { weightKg: weightForSet(weights, index) },
        });
      }
    }

    return this.getById(sessionId, currentUserId);
  }

  /** The workout's own note. Editable during the workout and after it. */
  async updateNote(
    sessionId: string,
    currentUserId: string,
    note: string | null,
  ): Promise<WorkoutSessionResponseDto> {
    const { count } = await this.prisma.workoutSession.updateMany({
      where: { id: sessionId, userId: currentUserId },
      data: { note: cleanNote(note) },
    });
    if (count === 0) {
      throw new NotFoundException('Workout session not found');
    }
    return this.getById(sessionId, currentUserId);
  }

  /**
   * Adds a warm-up set to any open workout, program day included: warm-ups do
   * not change the planned work. It goes in before the first unlogged set, so
   * it comes up next.
   */
  async addWarmup(
    sessionId: string,
    sessionExerciseId: string,
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockOpenSession(tx, sessionId, currentUserId);
      const lift = await tx.sessionExercise.findFirst({
        where: { id: sessionExerciseId, sessionId },
        include: { sets: { orderBy: { setNumber: 'asc' } } },
      });
      if (!lift) {
        throw new NotFoundException('Exercise not found');
      }
      if (lift.skippedAt) {
        throw new ConflictException('This lift was skipped');
      }
      if (lift.sets.length >= MAX_SETS_PER_LIFT) {
        throw new BadRequestException(
          `A lift can have at most ${MAX_SETS_PER_LIFT} sets`,
        );
      }
      // A warm-up comes before work still to do; after the last set there is
      // nothing left to warm up for.
      const at = lift.sets.find((set) => set.completedAt === null)?.setNumber;
      if (at === undefined) {
        throw new ConflictException(
          'Every set of this lift is logged; there is nothing left to warm up for',
        );
      }
      // (lift, set number) is unique, so make room in two moves: out of the
      // way, then back one higher. Neither move can collide.
      await tx.set.updateMany({
        where: { sessionExerciseId: lift.id, setNumber: { gte: at } },
        data: { setNumber: { increment: RENUMBER_OFFSET } },
      });
      await tx.set.updateMany({
        where: {
          sessionExerciseId: lift.id,
          setNumber: { gte: RENUMBER_OFFSET },
        },
        data: { setNumber: { decrement: RENUMBER_OFFSET - 1 } },
      });
      await tx.set.create({
        data: { sessionExerciseId: lift.id, setNumber: at, type: 'WARMUP' },
      });
    });
    return this.getById(sessionId, currentUserId);
  }

  /**
   * Removes an unlogged warm-up set from any open workout. Returns null when
   * the set is not a warm-up, so other sets keep their own rules.
   */
  async removeWarmup(
    sessionId: string,
    setId: string,
    currentUserId: string,
  ): Promise<WorkoutSessionResponseDto | null> {
    const found = await this.prisma.set.findFirst({
      where: {
        id: setId,
        sessionExercise: { sessionId, session: { userId: currentUserId } },
      },
      select: { type: true },
    });
    if (!found || found.type !== 'WARMUP') {
      return null;
    }
    await this.prisma.$transaction(async (tx) => {
      await this.lockOpenSession(tx, sessionId, currentUserId);
      const target = await tx.set.findFirst({ where: { id: setId } });
      if (!target) {
        throw new NotFoundException('Set not found');
      }
      if (target.completedAt !== null) {
        throw new ConflictException('A logged set cannot be removed');
      }
      await tx.set.delete({ where: { id: target.id } });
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
    return this.getById(sessionId, currentUserId);
  }

  /** Serialises changes to one open workout; any kind, program day or freestyle. */
  private async lockOpenSession(
    tx: Prisma.TransactionClient,
    sessionId: string,
    currentUserId: string,
  ): Promise<void> {
    const { count } = await tx.workoutSession.updateMany({
      where: { id: sessionId, userId: currentUserId, status: 'IN_PROGRESS' },
      data: { updatedAt: new Date() },
    });
    if (count > 0) {
      return;
    }
    const exists = await tx.workoutSession.count({
      where: { id: sessionId, userId: currentUserId },
    });
    if (exists === 0) {
      throw new NotFoundException('Workout session not found');
    }
    throw new ConflictException('Workout session is not in progress');
  }

  async complete(
    sessionId: string,
    currentUserId: string,
    claimedCompletedAt?: string,
  ): Promise<WorkoutSessionResponseDto> {
    await this.prisma.$transaction(async (tx) => {
      const session = await tx.workoutSession.findFirst({
        where: { id: sessionId, userId: currentUserId },
        include: {
          exercises: { include: { sets: true } },
        },
      });

      if (!session) {
        throw new NotFoundException('Workout session not found');
      }

      if (session.status === 'COMPLETED') {
        return;
      }

      if (session.status !== 'IN_PROGRESS') {
        throw new ConflictException('Workout session is not in progress');
      }

      const completedAt = resolveClientTime(
        claimedCompletedAt,
        new Date(),
        session.startedAt,
      );

      if (session.workoutId === null) {
        await this.completeFreestyle(tx, session, completedAt);
        return;
      }

      const active = session.exercises.filter((item) => item.skippedAt == null);
      // An unlogged warm-up is optional: it never holds up the planned work.
      const sets = active
        .flatMap((item) => item.sets)
        .filter((set) => set.type !== 'WARMUP' || set.completedAt !== null);
      if (
        active.length > 0 &&
        (sets.length === 0 || sets.some((set) => set.completedAt === null))
      ) {
        throw new BadRequestException(
          'Complete or skip remaining lifts before finishing this workout',
        );
      }
      await tx.set.deleteMany({
        where: {
          sessionExercise: { sessionId: session.id },
          type: 'WARMUP',
          completedAt: null,
        },
      });

      await tx.workoutSession.update({
        where: { id: session.id },
        data: {
          status: 'COMPLETED',
          completedAt,
        },
      });
      await this.workouts.advanceAfterComplete(
        tx,
        currentUserId,
        session.workoutId,
      );
    });

    return this.getById(sessionId, currentUserId);
  }

  /**
   * A freestyle session ends whenever the lifter says so: whatever was not
   * logged is dropped, and the program rotation is left alone.
   */
  private async completeFreestyle(
    tx: Prisma.TransactionClient,
    session: {
      id: string;
      exercises: readonly { sets: readonly { completedAt: Date | null }[] }[];
    },
    completedAt: Date,
  ): Promise<void> {
    const logged = session.exercises.some((item) =>
      item.sets.some((set) => set.completedAt !== null),
    );
    if (!logged) {
      throw new BadRequestException(
        'Log at least one set before finishing this workout',
      );
    }
    await tx.workoutSession.update({
      where: { id: session.id },
      data: { status: 'COMPLETED', completedAt },
    });
    await tx.set.deleteMany({
      where: { completedAt: null, sessionExercise: { sessionId: session.id } },
    });
    await tx.sessionExercise.deleteMany({
      where: { sessionId: session.id, sets: { none: {} } },
    });
  }

  private async createSessionTransaction(
    workoutId: string,
    currentUserId: string,
  ): Promise<string> {
    const template = await this.prisma.workoutExercise.findMany({
      where: { workoutId },
      orderBy: { order: 'asc' },
    });

    return this.prisma.$transaction(async (tx) => {
      // One open session per user: starting a workout ends any other one, so
      // none is left in progress forever. The client confirms this first.
      await tx.workoutSession.updateMany({
        where: {
          userId: currentUserId,
          status: 'IN_PROGRESS',
          // SQL's <> never matches NULL, so freestyle needs its own case.
          OR: [{ workoutId: null }, { workoutId: { not: workoutId } }],
        },
        data: { status: 'ABANDONED' },
      });

      const session = await tx.workoutSession.create({
        data: {
          userId: currentUserId,
          workoutId,
          status: 'IN_PROGRESS',
          startedAt: new Date(),
        },
      });

      for (const item of template) {
        const sessionExercise = await tx.sessionExercise.create({
          data: {
            sessionId: session.id,
            workoutExerciseId: item.id,
            exerciseId: item.exerciseId,
            order: item.order,
          },
        });

        if (item.targetSets > 0) {
          await tx.set.createMany({
            data: Array.from({ length: item.targetSets }, (_, index) => ({
              sessionExerciseId: sessionExercise.id,
              setNumber: index + 1,
              weightKg: item.targetWeightKg,
            })),
          });
        }
      }

      return session.id;
    });
  }
}
