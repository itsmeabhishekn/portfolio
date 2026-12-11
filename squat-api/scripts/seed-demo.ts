/**
 * Creates (or rebuilds) the public read-only demo account.
 *
 *   npm run demo:seed                 # 6 weeks of history
 *   npm run demo:seed -- --weeks 10
 *
 * Safe to re-run: the demo user's sessions and programs are wiped and rebuilt
 * in one transaction, so nobody ever sees a half-seeded account. Real users
 * are never touched: every query is scoped to the demo user's id.
 *
 * POST /auth/demo also needs DEMO_ENABLED=true on the API.
 */
import { fileURLToPath } from 'node:url';
import { Equipment, Prisma, PrismaClient, WorkoutSessionStatus } from '@prisma/client';
import { DEMO_AUTH_SUBJECT } from '../src/auth/demo-account.js';
import { importProgramForUser } from '../src/programs/import-program.js';
import { loadProgramCatalog } from '../src/programs/program-catalog.js';

const DEMO_EMAIL = 'demo@abhishekn.dev';
const DEMO_NAME = 'Demo Athlete';
const CATALOG = new URL('../data/programs/hypertrophy-stability.json', import.meta.url);

/** Training days per week (Mon, Tue, Thu, Fri, Sat). */
const TRAINING_WEEKDAYS = new Set([1, 2, 4, 5, 6]);

/** Rough working weights for a novice-intermediate lifter, by equipment. */
const START_KG: Record<Equipment, number | null> = {
  BARBELL: 40,
  DUMBBELL: 12,
  MACHINE: 35,
  CABLE: 20,
  BODYWEIGHT: null,
  OTHER: 10,
};

/** Smallest jump the gym allows, by equipment. */
const STEP_KG: Record<Equipment, number> = {
  BARBELL: 2.5,
  DUMBBELL: 1,
  MACHINE: 2.5,
  CABLE: 2.5,
  BODYWEIGHT: 0,
  OTHER: 1,
};

type Db = Prisma.TransactionClient;

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing. Run from squat-api with .env loaded.');
  }

  const weeks = Number(optionalArg('weeks') ?? 6);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) {
    throw new Error('--weeks must be a whole number from 1 to 52.');
  }

  const catalog = loadProgramCatalog(fileURLToPath(CATALOG));
  const prisma = new PrismaClient();

  try {
    const summary = await prisma.$transaction(
      async (tx) => {
        const user = await tx.user.upsert({
          where: { authSubject: DEMO_AUTH_SUBJECT },
          create: { authSubject: DEMO_AUTH_SUBJECT, email: DEMO_EMAIL, displayName: DEMO_NAME },
          update: { email: DEMO_EMAIL, displayName: DEMO_NAME },
          select: { id: true },
        });

        // Sessions first: they reference workouts with ON DELETE RESTRICT.
        await tx.workoutSession.deleteMany({ where: { userId: user.id } });
        await tx.program.deleteMany({ where: { userId: user.id } });

        const { programId } = await importProgramForUser(tx, user.id, catalog);
        const sessions = await seedHistory(tx, user.id, programId, weeks);
        return { userId: user.id, sessions };
      },
      { timeout: 120_000 },
    );

    console.log(
      `Demo account ${DEMO_EMAIL} (${summary.userId}) seeded with ${summary.sessions} completed sessions over ${weeks} weeks.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

async function seedHistory(
  tx: Db,
  userId: string,
  programId: string,
  weeks: number,
): Promise<number> {
  const workouts = await tx.workout.findMany({
    where: { programId },
    orderBy: { order: 'asc' },
    select: {
      id: true,
      workoutExercises: {
        orderBy: { order: 'asc' },
        select: {
          id: true,
          exerciseId: true,
          order: true,
          targetSets: true,
          repMin: true,
          repMax: true,
          restSeconds: true,
          exercise: { select: { equipment: true } },
        },
      },
    },
  });
  if (workouts.length === 0) {
    return 0;
  }

  const random = mulberry32(20_261_208);
  const days = trainingDays(weeks);
  let next = 0;

  for (const [index, day] of days.entries()) {
    const workout = workouts[next % workouts.length];
    next += 1;
    // 0 at the start of the block, 1 at the end: drives progressive overload.
    const progress = days.length === 1 ? 1 : index / (days.length - 1);

    const startedAt = atTime(day, 6 + Math.floor(random() * 3), Math.floor(random() * 50));
    let clock = startedAt.getTime() + 5 * 60_000;

    // Same lifecycle as the app: start IN_PROGRESS, finish COMPLETED with a
    // timestamp (a CHECK constraint refuses COMPLETED without completed_at).
    const session = await tx.workoutSession.create({
      data: { userId, workoutId: workout.id, status: WorkoutSessionStatus.IN_PROGRESS, startedAt },
      select: { id: true },
    });

    for (const item of workout.workoutExercises) {
      const equipment = item.exercise.equipment;
      const start = START_KG[equipment];
      const step = STEP_KG[equipment];
      const weight =
        start === null ? null : roundTo(start * (1 + 0.18 * progress), step || 1);

      const sets: Prisma.SetCreateManyInput[] = [];
      const sessionExercise = await tx.sessionExercise.create({
        data: {
          sessionId: session.id,
          workoutExerciseId: item.id,
          exerciseId: item.exerciseId,
          order: item.order,
        },
        select: { id: true },
      });

      for (let setNumber = 1; setNumber <= item.targetSets; setNumber += 1) {
        // Fatigue: later sets lose a rep or two; early in the block, reps sit low.
        const top = item.repMin + Math.round((item.repMax - item.repMin) * (0.4 + 0.6 * progress));
        // CHECK (reps > 0): never below 1, even for a 1-rep minimum.
        const reps = Math.max(1, item.repMin - 1, top - Math.floor(random() * setNumber));
        clock += (item.restSeconds + 40) * 1000;
        sets.push({
          sessionExerciseId: sessionExercise.id,
          setNumber,
          weightKg: weight,
          reps,
          rpe: Math.min(10, 7 + setNumber * 0.5 + Math.round(random() * 2) / 2),
          completedAt: new Date(clock),
        });
      }
      await tx.set.createMany({ data: sets });
    }

    await tx.workoutSession.update({
      where: { id: session.id },
      data: {
        status: WorkoutSessionStatus.COMPLETED,
        completedAt: new Date(clock + 3 * 60_000),
      },
    });
  }

  // The rolling split continues from wherever the history stopped.
  await tx.program.update({
    where: { id: programId },
    data: { nextWorkoutId: workouts[next % workouts.length].id },
  });

  return days.length;
}

/** Training days over the last `weeks` weeks, oldest first, ending yesterday. */
function trainingDays(weeks: number): Date[] {
  const days: Date[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let back = weeks * 7; back >= 1; back -= 1) {
    const day = new Date(today);
    day.setDate(today.getDate() - back);
    if (TRAINING_WEEKDAYS.has(day.getDay())) {
      days.push(day);
    }
  }
  return days;
}

function atTime(day: Date, hours: number, minutes: number): Date {
  const at = new Date(day);
  at.setHours(hours, minutes, 0, 0);
  return at;
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/** Small seeded PRNG so every rebuild produces the same history. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function optionalArg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) {
    return undefined;
  }
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for --${name}`);
  }
  return value;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
