import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import {
  GoogleIdentityVerifier,
  type GoogleIdentity,
} from '../src/auth/google-identity.service.js';
import { SessionTokenService } from '../src/auth/session-token.service.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { seedIds } from './fixtures/ids.js';
import { seedDatabase } from './fixtures/seed.js';

const OTHER_USER_ID = '11111111-1111-4111-8111-111111111199';
const OTHER_WORKOUT_ID = '33333333-3333-4333-8333-333333333399';

// Only the network call to Google is faked. Everything after it — token issuing,
// the guard, user creation, ownership — runs for real.
const googleAccounts = new Map<string, GoogleIdentity>();

const fakeGoogle: GoogleIdentityVerifier = {
  verify: async (credential: string): Promise<GoogleIdentity> => {
    const identity = googleAccounts.get(credential);
    if (!identity) {
      throw new UnauthorizedException('Google sign-in could not be verified.');
    }
    return identity;
  },
};

describe('Squat API e2e', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokens: SessionTokenService;
  let ownerToken: string;
  let otherToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleIdentityVerifier)
      .useValue(fakeGoogle)
      .compile();

    prisma = moduleRef.get(PrismaService);
    tokens = moduleRef.get(SessionTokenService);
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await seedDatabase(prisma);
    await ensureOtherUser();

    ownerToken = await tokens.issue(seedIds.user);
    otherToken = await tokens.issue(OTHER_USER_ID);
  });

  afterAll(async () => {
    await app.close();
  });

  function get(path: string, token: string = ownerToken) {
    return request(app.getHttpServer())
      .get(path)
      .set('Authorization', `Bearer ${token}`);
  }

  function post(path: string, token: string = ownerToken) {
    return request(app.getHttpServer())
      .post(path)
      .set('Authorization', `Bearer ${token}`);
  }

  function patch(path: string, token: string = ownerToken) {
    return request(app.getHttpServer())
      .patch(path)
      .set('Authorization', `Bearer ${token}`);
  }

  it('GET /health returns ok when the database is up', async () => {
    const response = await request(app.getHttpServer()).get('/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('rejects protected routes without a bearer token', async () => {
    const upcoming = await request(app.getHttpServer()).get(
      '/api/v1/workouts/upcoming',
    );
    expect(upcoming.status).toBe(401);

    const me = await request(app.getHttpServer()).get('/api/v1/auth/me');
    expect(me.status).toBe(401);
  });

  it('rejects a malformed or tampered session token', async () => {
    const wrongScheme = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', ownerToken);
    expect(wrongScheme.status).toBe(401);

    const tampered = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${ownerToken.slice(0, -3)}abc`);
    expect(tampered.status).toBe(401);

    const forged = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not-a-jwt');
    expect(forged.status).toBe(401);
  });

  it('rejects a session token for a user that no longer exists', async () => {
    const orphan = await tokens.issue('11111111-1111-4111-8111-1111111111ff');
    const response = await get('/api/v1/auth/me', orphan);
    expect(response.status).toBe(401);
  });

  it('rejects an invalid Google credential', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ credential: 'tampered-google-token' });
    expect(response.status).toBe(401);

    const empty = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ credential: '' });
    expect(empty.status).toBe(400);
  });

  it('creates a user on first Google sign-in with no training data', async () => {
    googleAccounts.set('credential-newcomer', {
      sub: 'google-sub-newcomer',
      email: 'newcomer@example.test',
      displayName: 'New Comer',
    });

    const signIn = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ credential: 'credential-newcomer' });

    expect(signIn.status).toBe(200);
    expect(typeof signIn.body.data.token).toBe('string');
    expect(signIn.body.data.user.email).toBe('newcomer@example.test');

    const token = signIn.body.data.token as string;

    const me = await get('/api/v1/auth/me', token);
    expect(me.status).toBe(200);
    expect(me.body.data.displayName).toBe('New Comer');

    const upcoming = await get('/api/v1/workouts/upcoming', token);
    expect(upcoming.status).toBe(404);

    const programs = await prisma.program.count({
      where: { userId: signIn.body.data.user.id as string },
    });
    expect(programs).toBe(0);
  });

  it('reuses the same user on repeat sign-in and refreshes the profile', async () => {
    googleAccounts.set('credential-repeat', {
      sub: 'google-sub-repeat',
      email: 'repeat@example.test',
      displayName: 'First Name',
    });

    const first = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ credential: 'credential-repeat' });
    expect(first.status).toBe(200);

    googleAccounts.set('credential-repeat', {
      sub: 'google-sub-repeat',
      email: 'renamed@example.test',
      displayName: 'Renamed Lifter',
    });

    const second = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ credential: 'credential-repeat' });
    expect(second.status).toBe(200);
    expect(second.body.data.user.id).toBe(first.body.data.user.id);
    expect(second.body.data.user.email).toBe('renamed@example.test');
    expect(second.body.data.user.displayName).toBe('Renamed Lifter');

    const count = await prisma.user.count({
      where: { googleSub: 'google-sub-repeat' },
    });
    expect(count).toBe(1);

    const programs = await prisma.program.count({
      where: { userId: first.body.data.user.id as string },
    });
    expect(programs).toBe(0);
  });

  it('keeps each Google identity on its own data', async () => {
    googleAccounts.set('credential-a', {
      sub: 'google-sub-a',
      email: 'lifter-a@example.test',
      displayName: 'Lifter A',
    });
    googleAccounts.set('credential-b', {
      sub: 'google-sub-b',
      email: 'lifter-b@example.test',
      displayName: 'Lifter B',
    });

    const a = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ credential: 'credential-a' });
    const b = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ credential: 'credential-b' });

    const tokenA = a.body.data.token as string;
    const tokenB = b.body.data.token as string;
    expect(a.body.data.user.id).not.toBe(b.body.data.user.id);

    const upcomingA = await get('/api/v1/workouts/upcoming', tokenA);
    const upcomingB = await get('/api/v1/workouts/upcoming', tokenB);
    expect(upcomingA.status).toBe(404);
    expect(upcomingB.status).toBe(404);

    const seedAsA = await get(`/api/v1/workouts/${seedIds.workoutPush}`, tokenA);
    const seedAsB = await get(`/api/v1/workouts/${seedIds.workoutPush}`, tokenB);
    expect(seedAsA.status).toBe(404);
    expect(seedAsB.status).toBe(404);
  });

  it('GET /api/v1/workouts/upcoming returns the next planned workout', async () => {
    const response = await get('/api/v1/workouts/upcoming');
    expect(response.status).toBe(200);
    expect(response.body.data.id).toBe(seedIds.workoutPush);
    expect(response.body.data.name).toBe('Push A');
    expect(response.body.data.exercises).toHaveLength(5);
    expect(response.body.data.exercises[0].targetSets).toBe(4);
  });

  it('does not return another users workout', async () => {
    const response = await get(
      `/api/v1/workouts/${seedIds.workoutPush}`,
      otherToken,
    );
    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Workout not found');
  });

  it('starts a workout atomically and resumes the same in-progress session', async () => {
    await clearOwnerSessions();

    const first = await post(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
    );
    expect(first.status).toBe(200);
    expect(first.body.data.status).toBe('in_progress');
    expect(first.body.data.exercises).toHaveLength(5);
    const setCount = first.body.data.exercises.reduce(
      (sum: number, item: { sets: unknown[] }) => sum + item.sets.length,
      0,
    );
    expect(setCount).toBe(16);

    const second = await post(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
    );
    expect(second.status).toBe(200);
    expect(second.body.data.id).toBe(first.body.data.id);

    const activeCount = await prisma.workoutSession.count({
      where: {
        userId: seedIds.user,
        workoutId: seedIds.workoutPush,
        status: 'IN_PROGRESS',
      },
    });
    expect(activeCount).toBe(1);

    const fetched = await get(
      `/api/v1/workout-sessions/${first.body.data.id}`,
    );
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.exercises[0].prescription.targetSets).toBe(4);
  });

  it('does not return another users session', async () => {
    const session = await prisma.workoutSession.findFirstOrThrow({
      where: { userId: seedIds.user, status: 'COMPLETED' },
    });
    const response = await get(
      `/api/v1/workout-sessions/${session.id}`,
      otherToken,
    );
    expect(response.status).toBe(404);
  });

  it('returns 404 when no in-progress session exists after cleanup', async () => {
    await clearOwnerSessions();

    const response = await get(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions/in-progress`,
    );
    expect(response.status).toBe(404);
  });

  it('does not create two in-progress sessions under concurrent starts', async () => {
    await clearOwnerSessions();

    const [first, second] = await Promise.all([
      post(`/api/v1/workouts/${seedIds.workoutPush}/sessions`),
      post(`/api/v1/workouts/${seedIds.workoutPush}/sessions`),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.data.id).toBe(second.body.data.id);

    const activeCount = await prisma.workoutSession.count({
      where: {
        userId: seedIds.user,
        workoutId: seedIds.workoutPush,
        status: 'IN_PROGRESS',
      },
    });
    expect(activeCount).toBe(1);
  });

  it('updates and completes a set for the current user', async () => {
    await clearOwnerSessions();

    const started = await post(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
    );
    const setId = started.body.data.exercises[0].sets[0].id as string;
    const sessionId = started.body.data.id as string;

    const invalidWeight = await patch(
      `/api/v1/workout-sessions/${sessionId}/sets/${setId}`,
    ).send({ weightKg: -1, reps: 5, completed: true });
    expect(invalidWeight.status).toBe(400);

    const invalidReps = await patch(
      `/api/v1/workout-sessions/${sessionId}/sets/${setId}`,
    ).send({ weightKg: 80, reps: 0, completed: true });
    expect(invalidReps.status).toBe(400);

    const invalidRpe = await patch(
      `/api/v1/workout-sessions/${sessionId}/sets/${setId}`,
    ).send({ weightKg: 80, reps: 5, rpe: 11, completed: true });
    expect(invalidRpe.status).toBe(400);

    const updated = await patch(
      `/api/v1/workout-sessions/${sessionId}/sets/${setId}`,
    ).send({ weightKg: 80, reps: 5, rpe: 8, completed: true });
    expect(updated.status).toBe(200);
    expect(updated.body.data.exercises[0].sets[0].completed).toBe(true);
    expect(updated.body.data.exercises[0].sets[0].completedAt).toBeTruthy();

    const persisted = await prisma.set.findUniqueOrThrow({
      where: { id: setId },
    });
    expect(persisted.completedAt).not.toBeNull();
    expect(Number(persisted.weightKg)).toBe(80);
  });

  it('rejects set updates from another session or user', async () => {
    const own = await prisma.workoutSession.findFirstOrThrow({
      where: { userId: seedIds.user, status: 'COMPLETED' },
      include: { exercises: { include: { sets: true } } },
    });
    const setId = own.exercises[0]?.sets[0]?.id;
    expect(setId).toBeDefined();

    const live = await prisma.workoutSession.findFirstOrThrow({
      where: { userId: seedIds.user, status: 'IN_PROGRESS' },
      include: { exercises: { include: { sets: true } } },
    });
    const liveSetId = live.exercises[0]?.sets[0]?.id;
    expect(liveSetId).toBeDefined();

    const mismatch = await patch(
      `/api/v1/workout-sessions/${live.id}/sets/${setId}`,
    ).send({ reps: 5 });
    expect(mismatch.status).toBe(404);

    const foreign = await patch(
      `/api/v1/workout-sessions/${live.id}/sets/${liveSetId}`,
      otherToken,
    ).send({ reps: 5 });
    expect(foreign.status).toBe(404);
  });

  it('completes a session only after every set is logged', async () => {
    await clearOwnerSessions();

    const started = await post(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
    );
    const sessionId = started.body.data.id as string;

    const tooSoon = await post(
      `/api/v1/workout-sessions/${sessionId}/complete`,
    );
    expect(tooSoon.status).toBe(400);

    const setIds = (
      started.body.data.exercises as { sets: { id: string }[] }[]
    ).flatMap((exercise) => exercise.sets.map((set) => set.id));

    for (const setId of setIds) {
      const patched = await patch(
        `/api/v1/workout-sessions/${sessionId}/sets/${setId}`,
      ).send({ weightKg: 50, reps: 5, completed: true });
      expect(patched.status).toBe(200);
    }

    const completed = await post(
      `/api/v1/workout-sessions/${sessionId}/complete`,
    );
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe('completed');
    expect(completed.body.data.completedAt).toBeTruthy();

    const reloaded = await get(`/api/v1/workout-sessions/${sessionId}`);
    expect(reloaded.body.data.exercises[0].sets[0].completed).toBe(true);

    const again = await post(
      `/api/v1/workout-sessions/${sessionId}/complete`,
    );
    expect(again.status).toBe(200);
    expect(again.body.data.id).toBe(sessionId);

    const setId = setIds[0];
    const after = await patch(
      `/api/v1/workout-sessions/${sessionId}/sets/${setId}`,
    ).send({ reps: 6 });
    expect(after.status).toBe(409);

    const foreign = await post(
      `/api/v1/workout-sessions/${sessionId}/complete`,
      otherToken,
    );
    expect(foreign.status).toBe(404);
  });

  it('skips a lift so the session can finish without logging it', async () => {
    await clearOwnerSessions();

    const started = await post(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
    );
    expect(started.status).toBe(200);
    const sessionId = started.body.data.id as string;
    const lifts = started.body.data.exercises as {
      id: string;
      skipped: boolean;
      exercise: { name: string };
      sets: { id: string }[];
    }[];
    const last = lifts.at(-1);
    expect(last?.exercise.name).toBe('Tricep Pushdown');

    const skipped = await patch(
      `/api/v1/workout-sessions/${sessionId}/exercises/${last?.id}`,
    ).send({ skipped: true });
    expect(skipped.status).toBe(200);
    const skippedLift = (
      skipped.body.data.exercises as { skipped: boolean; exercise: { name: string } }[]
    ).at(-1);
    expect(skippedLift?.skipped).toBe(true);
    expect(skippedLift?.exercise.name).toBe('Tricep Pushdown');

    const blockedSet = await patch(
      `/api/v1/workout-sessions/${sessionId}/sets/${last?.sets[0]?.id}`,
    ).send({ weightKg: 20, reps: 12, completed: true });
    expect(blockedSet.status).toBe(409);

    const tooSoon = await post(
      `/api/v1/workout-sessions/${sessionId}/complete`,
    );
    expect(tooSoon.status).toBe(400);

    for (const lift of lifts.slice(0, -1)) {
      const response = await patch(
        `/api/v1/workout-sessions/${sessionId}/exercises/${lift.id}`,
      ).send({ skipped: true });
      expect(response.status).toBe(200);
    }

    const completed = await post(
      `/api/v1/workout-sessions/${sessionId}/complete`,
    );
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe('completed');
  });

  it('swaps a programmed lift for another catalog exercise', async () => {
    await clearOwnerSessions();

    const started = await post(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
    );
    expect(started.status).toBe(200);
    const sessionId = started.body.data.id as string;
    const first = started.body.data.exercises[0] as {
      id: string;
      skipped: boolean;
      exercise: { name: string };
      prescription: { exercise: { name: string } };
      sets: { id: string }[];
    };
    expect(first.exercise.name).toBe('Barbell Bench Press');
    expect(first.sets).toHaveLength(4);

    const inclineId = '44444444-4444-4444-8444-444444444403';
    const swapped = await patch(
      `/api/v1/workout-sessions/${sessionId}/exercises/${first.id}`,
    ).send({ exerciseId: inclineId });
    expect(swapped.status).toBe(200);
    const live = swapped.body.data.exercises[0] as {
      skipped: boolean;
      exercise: { id: string; name: string };
      prescription: { exercise: { name: string } };
      sets: { id: string }[];
    };
    expect(live.exercise.id).toBe(inclineId);
    expect(live.exercise.name).toBe('Incline Dumbbell Press');
    expect(live.prescription.exercise.name).toBe('Barbell Bench Press');
    expect(live.skipped).toBe(false);
    expect(live.sets).toHaveLength(4);

    const logged = await patch(
      `/api/v1/workout-sessions/${sessionId}/sets/${live.sets[0].id}`,
    ).send({ weightKg: 32.5, reps: 8, completed: true });
    expect(logged.status).toBe(200);
    expect(logged.body.data.exercises[0].sets[0].completed).toBe(true);

    const foreign = await patch(
      `/api/v1/workout-sessions/${sessionId}/exercises/${first.id}`,
      otherToken,
    ).send({ skipped: true });
    expect(foreign.status).toBe(404);
  });

  it('keeps at most one open session per user', async () => {
    await clearOwnerSessions();

    const push = await post(`/api/v1/workouts/${seedIds.workoutPush}/sessions`);
    expect(push.status).toBe(200);
    const pull = await post(`/api/v1/workouts/${seedIds.workoutPull}/sessions`);
    expect(pull.status).toBe(200);

    const open = await prisma.workoutSession.findMany({
      where: { userId: seedIds.user, status: 'IN_PROGRESS' },
    });
    expect(open.map((row) => row.id)).toEqual([pull.body.data.id]);

    const earlier = await get(`/api/v1/workout-sessions/${push.body.data.id}`);
    expect(earlier.body.data.status).toBe('abandoned');

    const upcoming = await get('/api/v1/workouts/upcoming');
    expect(upcoming.body.data.id).toBe(seedIds.workoutPull);
    expect(upcoming.body.data.inProgress).toBe(true);
  });

  it('refuses to swap a lift once a set of it is logged', async () => {
    await clearOwnerSessions();

    const started = await post(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
    );
    const sessionId = started.body.data.id as string;
    const [first, second] = started.body.data.exercises as {
      id: string;
      sets: { id: string }[];
    }[];
    const inclineId = '44444444-4444-4444-8444-444444444403';

    await patch(
      `/api/v1/workout-sessions/${sessionId}/sets/${first?.sets[0]?.id}`,
    ).send({ weightKg: 60, reps: 5, completed: true });

    const blocked = await patch(
      `/api/v1/workout-sessions/${sessionId}/exercises/${first?.id}`,
    ).send({ exerciseId: inclineId });
    expect(blocked.status).toBe(409);

    const allowed = await patch(
      `/api/v1/workout-sessions/${sessionId}/exercises/${second?.id}`,
    ).send({ exerciseId: inclineId });
    expect(allowed.status).toBe(200);
  });

  it('reopens a completed set so it can be corrected', async () => {
    await clearOwnerSessions();

    const started = await post(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
    );
    const sessionId = started.body.data.id as string;
    const setId = started.body.data.exercises[0].sets[0].id as string;
    const path = `/api/v1/workout-sessions/${sessionId}/sets/${setId}`;

    await patch(path).send({ weightKg: 60, reps: 5, completed: true });
    const reopened = await patch(path).send({ completed: false });
    expect(reopened.status).toBe(200);
    const set = reopened.body.data.exercises[0].sets[0];
    expect(set).toMatchObject({ completed: false, weightKg: 60, reps: 5 });

    const fixed = await patch(path).send({ reps: 6, completed: true });
    expect(fixed.body.data.exercises[0].sets[0]).toMatchObject({
      completed: true,
      reps: 6,
    });
  });

  it('skips only the queued day while another day is chosen', async () => {
    await clearOwnerSessions();
    const rotation: string[] = [
      seedIds.workoutPush,
      seedIds.workoutPull,
      seedIds.workoutLegs,
    ];

    const before = await get('/api/v1/workouts/upcoming');
    const queued = before.body.data.id as string;
    const other = rotation.find((id) => id !== queued) as string;

    const chosen = await post('/api/v1/workouts/upcoming/choose').send({
      workoutId: other,
    });
    expect(chosen.body.data.id).toBe(other);

    const skipped = await post('/api/v1/workouts/upcoming/skip');
    expect(skipped.status).toBe(200);
    const expected = rotation[(rotation.indexOf(queued) + 1) % rotation.length];
    expect(skipped.body.data.id).toBe(expected);
    expect(skipped.body.data.source).toBe('rotation');
  });

  it('reports history and progress from completed sessions', async () => {
    await clearOwnerSessions({ includeFinished: true });

    const started = await post(
      `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
    );
    const sessionId = started.body.data.id as string;
    const lifts = started.body.data.exercises as {
      exercise: { name: string };
      sets: { id: string }[];
    }[];

    for (const [liftIndex, lift] of lifts.entries()) {
      for (const [setIndex, set] of lift.sets.entries()) {
        // One heavier bench single-digit set becomes the bench record.
        const heavy = liftIndex === 0 && setIndex === 0;
        const response = await patch(
          `/api/v1/workout-sessions/${sessionId}/sets/${set.id}`,
        ).send({ weightKg: heavy ? 60 : 50, reps: 5, completed: true });
        expect(response.status).toBe(200);
      }
    }
    const completed = await post(
      `/api/v1/workout-sessions/${sessionId}/complete`,
    );
    expect(completed.status).toBe(200);

    const history = await get('/api/v1/progress/history');
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0]).toMatchObject({
      id: sessionId,
      name: 'Push A',
      setCount: 16,
      volumeKg: 15 * 250 + 300,
    });
    expect(history.body.data[0].exerciseNames).toHaveLength(lifts.length);

    const progress = await get('/api/v1/progress');
    expect(progress.status).toBe(200);
    const bench = (
      progress.body.data.records as { exerciseName: string }[]
    ).find((record) => record.exerciseName === 'Barbell Bench Press');
    expect(bench).toMatchObject({ weightKg: 60, reps: 5, estimated1RmKg: 70 });
    expect(progress.body.data.series).toHaveLength(lifts.length);
    expect(progress.body.data.latestRecord).not.toBeNull();

    const foreign = await get('/api/v1/progress/history', otherToken);
    expect(foreign.body.data).toEqual([]);
  });

  async function clearOwnerSessions(
    options: { includeFinished?: boolean } = {},
  ): Promise<void> {
    const session = {
      userId: seedIds.user,
      ...(options.includeFinished ? {} : { status: 'IN_PROGRESS' as const }),
    };
    await prisma.set.deleteMany({ where: { sessionExercise: { session } } });
    await prisma.sessionExercise.deleteMany({ where: { session } });
    await prisma.workoutSession.deleteMany({ where: session });
  }

  async function ensureOtherUser(): Promise<void> {
    await prisma.user.upsert({
      where: { id: OTHER_USER_ID },
      update: {},
      create: {
        id: OTHER_USER_ID,
        googleSub: 'google-sub-fixture-other',
        email: 'other@squat.test',
        displayName: 'Other Lifter',
        programs: {
          create: {
            name: 'Other Program',
            description: 'Ownership fixture',
            workouts: {
              create: {
                id: OTHER_WORKOUT_ID,
                name: 'Other Workout',
                order: 1,
              },
            },
          },
        },
      },
    });
  }
});
