import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import { SessionTokenService } from '../src/auth/session-token.service.js';
import {
  SupabaseTokenVerifier,
  type SupabaseIdentity,
} from '../src/auth/supabase-identity.service.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { seedIds } from './fixtures/ids.js';
import { OWNER_AUTH_SUBJECT, seedDatabase } from './fixtures/seed.js';

const OTHER_USER_ID = '11111111-1111-4111-8111-111111111199';
const OTHER_AUTH_SUBJECT = '22222222-aaaa-4aaa-8aaa-222222222299';
const OTHER_WORKOUT_ID = '33333333-3333-4333-8333-333333333399';

// Only Supabase's signature check is faked: a token is "sb:<key>" looked up
// here. Everything after it — the guard, user creation, ownership — runs for real.
const supabaseAccounts = new Map<string, SupabaseIdentity>();

function supabaseToken(key: string, identity: Omit<SupabaseIdentity, 'viaGoogle'>) {
  supabaseAccounts.set(key, { viaGoogle: true, ...identity });
  return `sb:${key}`;
}

const fakeSupabase: SupabaseTokenVerifier = {
  recognizes: (token: string) => token.startsWith('sb:'),
  verify: async (token: string): Promise<SupabaseIdentity> => {
    const identity = supabaseAccounts.get(token.slice(3));
    if (!identity) {
      throw new UnauthorizedException('Your session has expired.');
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
      .overrideProvider(SupabaseTokenVerifier)
      .useValue(fakeSupabase)
      .compile();

    prisma = moduleRef.get(PrismaService);
    tokens = moduleRef.get(SessionTokenService);
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await seedDatabase(prisma);
    await ensureOtherUser();

    ownerToken = supabaseToken('owner', {
      sub: OWNER_AUTH_SUBJECT,
      email: 'alex@squat.test',
      displayName: 'Alex Rivera',
    });
    otherToken = supabaseToken('other', {
      sub: OTHER_AUTH_SUBJECT,
      email: 'other@squat.test',
      displayName: 'Other Lifter',
    });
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

  function del(path: string, token: string = ownerToken) {
    return request(app.getHttpServer())
      .delete(path)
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

  it('rejects a malformed or unverified token', async () => {
    const wrongScheme = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', ownerToken);
    expect(wrongScheme.status).toBe(401);

    const unverified = await get('/api/v1/auth/me', 'sb:nobody');
    expect(unverified.status).toBe(401);

    const forged = await get('/api/v1/auth/me', 'not-a-jwt');
    expect(forged.status).toBe(401);
  });

  it('rejects a demo token for a user that no longer exists', async () => {
    const orphan = await tokens.issueDemo('11111111-1111-4111-8111-1111111111ff');
    const response = await get('/api/v1/auth/me', orphan);
    expect(response.status).toBe(401);
  });

  it('no longer offers Google sign-in', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ credential: 'anything' });
    expect([401, 404]).toContain(response.status);
  });

  it('creates a user on the first Supabase request with no training data', async () => {
    const token = supabaseToken('newcomer', {
      sub: '22222222-aaaa-4aaa-8aaa-222222222201',
      email: 'newcomer@example.test',
      displayName: 'New Comer',
    });

    const me = await get('/api/v1/auth/me', token);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe('newcomer@example.test');
    expect(me.body.data.displayName).toBe('New Comer');
    expect(me.body.data.readOnly).toBe(false);

    const upcoming = await get('/api/v1/workouts/upcoming', token);
    expect(upcoming.status).toBe(404);

    const programs = await prisma.program.count({
      where: { userId: me.body.data.id as string },
    });
    expect(programs).toBe(0);
  });

  it('reuses the same user on later requests and refreshes the profile', async () => {
    const sub = '22222222-aaaa-4aaa-8aaa-222222222202';
    const token = supabaseToken('repeat', {
      sub,
      email: 'repeat@example.test',
      displayName: 'First Name',
    });

    const first = await get('/api/v1/auth/me', token);
    expect(first.status).toBe(200);

    supabaseToken('repeat', {
      sub,
      email: 'renamed@example.test',
      displayName: 'Renamed Lifter',
    });

    const second = await get('/api/v1/auth/me', token);
    expect(second.status).toBe(200);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(second.body.data.email).toBe('renamed@example.test');
    expect(second.body.data.displayName).toBe('Renamed Lifter');

    const count = await prisma.user.count({ where: { authSubject: sub } });
    expect(count).toBe(1);
  });

  it('hands a Google-era account to its owner on first Supabase request', async () => {
    const legacy = await prisma.user.create({
      data: {
        authSubject: '108234567890123456789',
        email: 'returning@example.test',
        displayName: 'Old Name',
      },
    });
    const sub = '22222222-aaaa-4aaa-8aaa-222222222203';
    const token = supabaseToken('returning', {
      sub,
      email: 'returning@example.test',
      displayName: 'Returning Lifter',
    });

    const me = await get('/api/v1/auth/me', token);
    expect(me.status).toBe(200);
    expect(me.body.data.id).toBe(legacy.id);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: legacy.id } });
    expect(row.authSubject).toBe(sub);
  });

  it('keeps each Supabase identity on its own data', async () => {
    const tokenA = supabaseToken('a', {
      sub: '22222222-aaaa-4aaa-8aaa-2222222222a1',
      email: 'lifter-a@example.test',
      displayName: 'Lifter A',
    });
    const tokenB = supabaseToken('b', {
      sub: '22222222-aaaa-4aaa-8aaa-2222222222b1',
      email: 'lifter-b@example.test',
      displayName: 'Lifter B',
    });

    const a = await get('/api/v1/auth/me', tokenA);
    const b = await get('/api/v1/auth/me', tokenB);
    expect(a.body.data.id).not.toBe(b.body.data.id);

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

  describe('resuming a finished session', () => {
    const BASE = '/api/v1/workout-sessions';

    async function finishUpcoming(): Promise<{ id: string; workoutId: string }> {
      const upcoming = await get('/api/v1/workouts/upcoming');
      const workoutId = upcoming.body.data.id;
      const started = await post(`/api/v1/workouts/${workoutId}/sessions`);
      const id = started.body.data.id;
      for (const lift of started.body.data.exercises) {
        for (const set of lift.sets) {
          await patch(`${BASE}/${id}/sets/${set.id}`).send({
            weightKg: 50,
            reps: 8,
            completed: true,
          });
        }
      }
      expect((await post(`${BASE}/${id}/complete`)).status).toBe(200);
      return { id, workoutId };
    }

    it('reopens a program day and puts it back in the rotation', async () => {
      await clearOwnerSessions({ includeFinished: true });
      const { id, workoutId } = await finishUpcoming();
      const next = await get('/api/v1/workouts/upcoming');
      expect(next.body.data.id).not.toBe(workoutId);
      const history = await get('/api/v1/progress/history');
      expect(history.body.data[0]).toMatchObject({ id, canResume: true });

      // Pretend it took 30 minutes and ended an hour ago.
      const hour = 3_600_000;
      await prisma.workoutSession.update({
        where: { id },
        data: {
          startedAt: new Date(Date.now() - 1.5 * hour),
          completedAt: new Date(Date.now() - hour),
        },
      });

      const resumed = await post(`${BASE}/${id}/resume`);
      expect(resumed.status).toBe(200);
      expect(resumed.body.data).toMatchObject({
        status: 'in_progress',
        completedAt: null,
        canResume: false,
      });
      expect(
        resumed.body.data.exercises.every((lift: { sets: { completed: boolean }[] }) =>
          lift.sets.every((set) => set.completed),
        ),
      ).toBe(true);
      const program = await prisma.program.findUniqueOrThrow({
        where: { id: seedIds.program },
      });
      expect(program.nextWorkoutId).toBe(workoutId);

      // A second tap is harmless.
      expect((await post(`${BASE}/${id}/resume`)).status).toBe(200);

      // Finishing again advances once, and the break is not counted.
      expect((await post(`${BASE}/${id}/complete`)).status).toBe(200);
      const after = await get('/api/v1/workouts/upcoming');
      expect(after.body.data.id).toBe(next.body.data.id);
      const again = await get('/api/v1/progress/history');
      expect(again.body.data).toHaveLength(1);
      expect(again.body.data[0].durationMinutes).toBe(30);
    });

    it('replaces another open session and keeps a freestyle one editable', async () => {
      await clearOwnerSessions({ includeFinished: true });
      const lifts = await prisma.exercise.findMany({ take: 2 });
      const id = (await post(`${BASE}/freestyle`)).body.data.id;
      const added = await post(`${BASE}/${id}/exercises`).send({
        exerciseIds: [lifts[0].id],
      });
      await patch(
        `${BASE}/${id}/sets/${added.body.data.exercises[0].sets[0].id}`,
      ).send({ weightKg: 20, reps: 10, completed: true });
      await post(`${BASE}/${id}/complete`);

      const other = await post(
        `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
      );
      expect((await post(`${BASE}/${id}/resume`)).status).toBe(200);
      const replaced = await get(`${BASE}/${other.body.data.id}`);
      expect(replaced.body.data.status).toBe('abandoned');

      const more = await post(`${BASE}/${id}/exercises`).send({
        exerciseIds: [lifts[1].id],
      });
      expect(more.body.data.exercises).toHaveLength(2);
      await clearOwnerSessions();
    });

    it('refuses old, discarded and foreign sessions', async () => {
      await clearOwnerSessions({ includeFinished: true });
      const { id } = await finishUpcoming();
      expect((await post(`${BASE}/${id}/resume`, otherToken)).status).toBe(404);

      await prisma.workoutSession.update({
        where: { id },
        data: { completedAt: new Date(Date.now() - 13 * 3_600_000) },
      });
      expect((await post(`${BASE}/${id}/resume`)).status).toBe(409);
      expect((await get(`${BASE}/${id}`)).body.data.canResume).toBe(false);

      const open = (await post(`${BASE}/freestyle`)).body.data.id;
      await post(`${BASE}/${open}/discard`);
      expect((await post(`${BASE}/${open}/resume`)).status).toBe(409);
      await clearOwnerSessions({ includeFinished: true });
    });
  });

  describe('freestyle sessions', () => {
    const BASE = '/api/v1/workout-sessions';

    async function exerciseId(name: string): Promise<string> {
      const row = await prisma.exercise.findFirstOrThrow({ where: { name } });
      return row.id;
    }

    it('logs a cherry-picked workout without moving the rotation', async () => {
      await clearOwnerSessions({ includeFinished: true });
      const before = await get('/api/v1/workouts/upcoming');
      const bench = await exerciseId('Barbell Bench Press');

      // First session: gives bench a logged weight to prefill from later.
      const first = await post(`${BASE}/freestyle`);
      expect(first.status).toBe(200);
      expect(first.body.data).toMatchObject({
        workoutId: null,
        name: 'Freestyle workout',
        status: 'in_progress',
        exercises: [],
      });
      const firstId = first.body.data.id;

      const resumed = await post(`${BASE}/freestyle`);
      expect(resumed.body.data.id).toBe(firstId);
      const open = await get(`${BASE}/in-progress`);
      expect(open.body.data.id).toBe(firstId);

      const nothingLogged = await post(`${BASE}/${firstId}/complete`);
      expect(nothingLogged.status).toBe(400);

      const others = await prisma.exercise.findMany({
        where: { id: { not: bench } },
        take: 2,
      });
      const added = await post(`${BASE}/${firstId}/exercises`).send({
        exerciseIds: [bench, ...others.map((row) => row.id)],
      });
      expect(added.status).toBe(200);
      const lifts = added.body.data.exercises;
      expect(lifts).toHaveLength(3);
      expect(lifts[0]).toMatchObject({
        exercise: { id: bench },
        prescription: { targetSets: 3, repMin: 8, repMax: 12, restSeconds: 90 },
      });

      const duplicate = await post(`${BASE}/${firstId}/exercises`).send({
        exerciseIds: [bench],
      });
      expect(duplicate.status).toBe(409);

      const logged = await patch(
        `${BASE}/${firstId}/sets/${lifts[0].sets[0].id}`,
      ).send({ weightKg: 72.5, reps: 8, completed: true });
      expect(logged.status).toBe(200);

      const removeLogged = await del(
        `${BASE}/${firstId}/sets/${lifts[0].sets[0].id}`,
      );
      expect(removeLogged.status).toBe(409);
      const removeLoggedLift = await del(
        `${BASE}/${firstId}/exercises/${lifts[0].id}`,
      );
      expect(removeLoggedLift.status).toBe(409);

      const removedLift = await del(
        `${BASE}/${firstId}/exercises/${lifts[2].id}`,
      );
      expect(removedLift.body.data.exercises).toHaveLength(2);

      const extra = await post(
        `${BASE}/${firstId}/exercises/${lifts[0].id}/sets`,
      );
      expect(extra.body.data.exercises[0].sets).toHaveLength(4);

      // Removing a middle set keeps the numbering gapless.
      const trimmed = await del(
        `${BASE}/${firstId}/sets/${lifts[0].sets[1].id}`,
      );
      expect(
        trimmed.body.data.exercises[0].sets.map(
          (set: { setNumber: number }) => set.setNumber,
        ),
      ).toEqual([1, 2, 3]);

      const done = await post(`${BASE}/${firstId}/complete`);
      expect(done.status).toBe(200);
      expect(done.body.data.status).toBe('completed');
      expect(done.body.data.exercises).toHaveLength(1);
      expect(done.body.data.exercises[0].sets).toHaveLength(1);

      const history = await get('/api/v1/progress/history');
      expect(history.body.data[0]).toMatchObject({
        id: firstId,
        workoutId: null,
        name: 'Freestyle workout',
        setCount: 1,
        volumeKg: 580,
      });
      const progress = await get('/api/v1/progress');
      expect(progress.body.data.records[0]).toMatchObject({
        exerciseId: bench,
        weightKg: 72.5,
      });

      const after = await get('/api/v1/workouts/upcoming');
      expect(after.body.data.id).toBe(before.body.data.id);

      // Second session: weights come from the last one, also on a swap.
      const second = await post(`${BASE}/freestyle`);
      const secondId = second.body.data.id;
      const other = await post(`${BASE}/${secondId}/exercises`).send({
        exerciseIds: [others[0].id],
      });
      const otherLift = other.body.data.exercises[0];
      expect(otherLift.sets[0].weightKg).toBeNull();
      const swapped = await patch(
        `${BASE}/${secondId}/exercises/${otherLift.id}`,
      ).send({ exerciseId: bench });
      expect(
        swapped.body.data.exercises[0].sets.map(
          (set: { weightKg: number }) => set.weightKg,
        ),
      ).toEqual([72.5, 72.5, 72.5]);

      // A warm-up doesn't count as the set a lift must keep.
      let sets = swapped.body.data.exercises[0].sets as { id: string; type: string }[];
      for (const set of sets.slice(1)) {
        await del(`${BASE}/${secondId}/sets/${set.id}`).expect(200);
      }
      const warmed = await post(
        `${BASE}/${secondId}/exercises/${otherLift.id}/sets`,
      ).send({ type: 'warmup' });
      sets = warmed.body.data.exercises[0].sets;
      expect(sets.map((set) => set.type)).toEqual(['warmup', 'working']);
      const lastWorking = await del(`${BASE}/${secondId}/sets/${sets[1]!.id}`);
      expect(lastWorking.status).toBe(409);
      const warmupGone = await del(`${BASE}/${secondId}/sets/${sets[0]!.id}`);
      expect(warmupGone.status).toBe(200);

      const discarded = await post(`${BASE}/${secondId}/discard`);
      expect(discarded.body.data.status).toBe('abandoned');
      expect((await get(`${BASE}/in-progress`)).status).toBe(404);
    });

    it('shares the one-open-session rule with program days', async () => {
      await clearOwnerSessions();
      const planned = await post(
        `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
      );
      const freestyle = await post(`${BASE}/freestyle`);
      const abandoned = await get(`${BASE}/${planned.body.data.id}`);
      expect(abandoned.body.data.status).toBe('abandoned');

      // Changing the program day does not touch the freestyle session...
      await post('/api/v1/workouts/upcoming/choose').send({
        workoutId: seedIds.workoutLegs,
      });
      const open = await get(`${BASE}/in-progress`);
      expect(open.body.data.id).toBe(freestyle.body.data.id);
      const upcoming = await get('/api/v1/workouts/upcoming');
      expect(upcoming.body.data.inProgress).toBe(false);

      // ...but starting one replaces it.
      const restarted = await post(
        `/api/v1/workouts/${seedIds.workoutPush}/sessions`,
      );
      expect(restarted.status).toBe(200);
      const replaced = await get(`${BASE}/${freestyle.body.data.id}`);
      expect(replaced.body.data.status).toBe('abandoned');

      // A program day keeps its planned shape.
      const edit = await post(
        `${BASE}/${restarted.body.data.id}/exercises`,
      ).send({ exerciseIds: [await exerciseId('Barbell Bench Press')] });
      expect(edit.status).toBe(409);
      await clearOwnerSessions();
    });

    it('survives concurrent starts and edits', async () => {
      await clearOwnerSessions();
      const starts = await Promise.all(
        Array.from({ length: 4 }, () => post(`${BASE}/freestyle`)),
      );
      expect(starts.map((row) => row.status)).toEqual([200, 200, 200, 200]);
      expect(new Set(starts.map((row) => row.body.data.id)).size).toBe(1);

      const id = starts[0].body.data.id;
      const picks = await prisma.exercise.findMany({ take: 4 });
      const adds = await Promise.all(
        picks.map((row) =>
          post(`${BASE}/${id}/exercises`).send({ exerciseIds: [row.id] }),
        ),
      );
      expect(adds.map((row) => row.status)).toEqual([200, 200, 200, 200]);
      const session = await get(`${BASE}/${id}`);
      expect(session.body.data.exercises).toHaveLength(4);
      await clearOwnerSessions();
    });

    it('is closed to other users', async () => {
      await clearOwnerSessions();
      const mine = await post(`${BASE}/freestyle`);
      const id = mine.body.data.id;
      const add = await post(`${BASE}/${id}/exercises`, otherToken).send({
        exerciseIds: [await exerciseId('Barbell Bench Press')],
      });
      expect(add.status).toBe(404);
      const discard = await post(`${BASE}/${id}/discard`, otherToken);
      expect(discard.status).toBe(404);
      const open = await get(`${BASE}/in-progress`);
      expect(open.body.data.id).toBe(id);
      await clearOwnerSessions();
    });
  });

  describe('workout logging: warm-ups, set types, notes, device times, last time', () => {
    type ApiSet = { id: string; setNumber: number; type: string; completed: boolean };
    type ApiLift = {
      id: string;
      note: string | null;
      sets: ApiSet[];
      previous?: {
        date: string;
        note: string | null;
        sets: { weightKg: number | null; reps: number | null; type: string }[];
      } | null;
    };
    let sessionId: string;
    let lift: ApiLift;
    const startedAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const setTime = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const finishTime = new Date(Date.now() - 30 * 60 * 1000).toISOString();

    const lifts = (body: { data: { exercises: ApiLift[] } }) => body.data.exercises;
    const shape = (sets: ApiSet[]) => sets.map((set) => [set.setNumber, set.type]);

    it('starts a program day with no last time for a never-done lift', async () => {
      await clearOwnerSessions({ includeFinished: true });
      const started = await post(`/api/v1/workouts/${seedIds.workoutPush}/sessions`);
      expect(started.status).toBe(200);
      sessionId = started.body.data.id as string;
      await prisma.workoutSession.update({
        where: { id: sessionId },
        data: { startedAt },
      });

      const open = await get(`/api/v1/workout-sessions/${sessionId}`);
      lift = lifts(open.body)[0]!;
      expect(lift.previous).toBeNull();
      expect(lift.note).toBeNull();
      expect(open.body.data.note).toBeNull();
      expect(lift.sets.every((set) => set.type === 'working')).toBe(true);
    });

    it('inserts warm-ups before the first unlogged set and keeps numbering tight', async () => {
      const first = await post(
        `/api/v1/workout-sessions/${sessionId}/exercises/${lift.id}/sets`,
      ).send({ type: 'warmup' });
      expect(first.status).toBe(200);
      lift = lifts(first.body)[0]!;
      expect(shape(lift.sets)).toEqual([
        [1, 'warmup'],
        [2, 'working'],
        [3, 'working'],
        [4, 'working'],
        [5, 'working'],
      ]);

      const logged = await patch(
        `/api/v1/workout-sessions/${sessionId}/sets/${lift.sets[0]!.id}`,
      ).send({ weightKg: 60, reps: 5, completed: true, completedAt: setTime });
      expect(logged.status).toBe(200);

      const second = await post(
        `/api/v1/workout-sessions/${sessionId}/exercises/${lift.id}/sets`,
      ).send({ type: 'warmup' });
      lift = lifts(second.body)[0]!;
      expect(shape(lift.sets)).toEqual([
        [1, 'warmup'],
        [2, 'warmup'],
        [3, 'working'],
        [4, 'working'],
        [5, 'working'],
        [6, 'working'],
      ]);
      expect(lift.sets[0]!.completed).toBe(true);

      const removed = await del(
        `/api/v1/workout-sessions/${sessionId}/sets/${lift.sets[1]!.id}`,
      );
      expect(removed.status).toBe(200);
      lift = lifts(removed.body)[0]!;
      expect(shape(lift.sets)).toEqual([
        [1, 'warmup'],
        [2, 'working'],
        [3, 'working'],
        [4, 'working'],
        [5, 'working'],
      ]);
    });

    it('keeps the planned working sets of a program day fixed', async () => {
      const extra = await post(
        `/api/v1/workout-sessions/${sessionId}/exercises/${lift.id}/sets`,
      ).send({});
      expect(extra.status).toBe(409);
      const removeWorking = await del(
        `/api/v1/workout-sessions/${sessionId}/sets/${lift.sets[1]!.id}`,
      );
      expect(removeWorking.status).toBe(409);
      const badType = await post(
        `/api/v1/workout-sessions/${sessionId}/exercises/${lift.id}/sets`,
      ).send({ type: 'cooldown' });
      expect(badType.status).toBe(400);
    });

    it('stores set types and the time the set was logged on the device', async () => {
      const all = lifts((await get(`/api/v1/workout-sessions/${sessionId}`)).body);
      for (const item of all) {
        for (const set of item.sets) {
          if (set.completed) {
            continue;
          }
          const last = set.id === item.sets.at(-1)!.id && item.id === lift.id;
          const response = await patch(
            `/api/v1/workout-sessions/${sessionId}/sets/${set.id}`,
          ).send({
            weightKg: 80,
            reps: 8,
            completed: true,
            completedAt: setTime,
            ...(last ? { type: 'drop' } : {}),
          });
          expect(response.status).toBe(200);
        }
      }

      const stored = await prisma.set.findMany({
        where: { sessionExercise: { sessionId } },
      });
      expect(stored.every((set) => set.completedAt?.toISOString() === setTime)).toBe(true);
      expect(stored.filter((set) => set.type === 'DROP')).toHaveLength(1);
      expect(stored.filter((set) => set.type === 'WARMUP')).toHaveLength(1);
    });

    it('takes notes on a lift and on the workout, trimmed, and clears them', async () => {
      const noted = await patch(
        `/api/v1/workout-sessions/${sessionId}/exercises/${lift.id}`,
      ).send({ note: '  Belt on the top set  ' });
      expect(noted.status).toBe(200);
      expect(lifts(noted.body)[0]!.note).toBe('Belt on the top set');

      const tooLong = await patch(
        `/api/v1/workout-sessions/${sessionId}`,
      ).send({ note: 'x'.repeat(1001) });
      expect(tooLong.status).toBe(400);

      const cleared = await patch(`/api/v1/workout-sessions/${sessionId}`).send({ note: '   ' });
      expect(cleared.status).toBe(200);
      expect(cleared.body.data.note).toBeNull();
    });

    it('finishes at the device time, and notes stay editable afterwards', async () => {
      // Every set is logged: there is nothing left to warm up for.
      const late = await post(
        `/api/v1/workout-sessions/${sessionId}/exercises/${lift.id}/sets`,
      ).send({ type: 'warmup' });
      expect(late.status).toBe(409);

      // A warm-up added and never done does not hold the workout up; it goes.
      const spareAt = await prisma.set.aggregate({
        where: { sessionExerciseId: lift.id },
        _max: { setNumber: true },
      });
      await prisma.set.create({
        data: {
          sessionExerciseId: lift.id,
          setNumber: (spareAt._max.setNumber ?? 0) + 1,
          type: 'WARMUP',
        },
      });

      const done = await post(`/api/v1/workout-sessions/${sessionId}/complete`).send({
        completedAt: finishTime,
      });
      expect(done.status).toBe(200);
      const warmups = await prisma.set.count({
        where: { sessionExercise: { sessionId }, type: 'WARMUP' },
      });
      expect(warmups).toBe(1);
      expect(done.body.data.status).toBe('completed');
      expect(done.body.data.completedAt).toBe(finishTime);
      // Last time is only for an open workout.
      expect(lifts(done.body)[0]!.previous).toBeUndefined();

      const note = await patch(`/api/v1/workout-sessions/${sessionId}`).send({
        note: 'Felt strong',
      });
      expect(note.body.data.note).toBe('Felt strong');
      const liftNote = await patch(
        `/api/v1/workout-sessions/${sessionId}/exercises/${lift.id}`,
      ).send({ note: 'Belt from set 2' });
      expect(liftNote.status).toBe(200);
      const skipAfter = await patch(
        `/api/v1/workout-sessions/${sessionId}/exercises/${lift.id}`,
      ).send({ skipped: true });
      expect(skipAfter.status).toBe(409);
      const foreign = await patch(`/api/v1/workout-sessions/${sessionId}`, otherToken).send({
        note: 'not mine',
      });
      expect(foreign.status).toBe(404);
    });

    it('leaves warm-ups out of history and records', async () => {
      const history = await get('/api/v1/progress/history');
      const item = (history.body.data as { id: string; setCount: number; volumeKg: number }[]).find(
        (entry) => entry.id === sessionId,
      );
      const stored = await prisma.set.findMany({
        where: { sessionExercise: { sessionId } },
      });
      const working = stored.filter((set) => set.type !== 'WARMUP');
      expect(item?.setCount).toBe(working.length);
      expect(item?.volumeKg).toBe(working.length * 80 * 8);
    });

    it('shows last time, warm-ups and note included, on the next workout', async () => {
      const next = await post(`/api/v1/workouts/${seedIds.workoutPush}/sessions`);
      expect(next.status).toBe(200);
      const previous = lifts(next.body)[0]!.previous;
      expect(previous?.date).toBe(finishTime);
      expect(previous?.note).toBe('Belt from set 2');
      expect(previous?.sets[0]).toEqual({ weightKg: 60, reps: 5, rpe: null, type: 'warmup' });
      expect(previous?.sets.at(-1)?.type).toBe('drop');
      await clearOwnerSessions();
    });
  });

  describe('weight unit preference', () => {
    it('defaults to kg, switches to lb, and rejects anything else', async () => {
      const me = await get('/api/v1/auth/me');
      expect(me.body.data.weightUnit).toBe('kg');

      const changed = await patch('/api/v1/auth/me/preferences').send({ weightUnit: 'lb' });
      expect(changed.status).toBe(200);
      expect(changed.body.data.weightUnit).toBe('lb');
      expect((await get('/api/v1/auth/me')).body.data.weightUnit).toBe('lb');
      // Another user is unaffected.
      expect((await get('/api/v1/auth/me', otherToken)).body.data.weightUnit).toBe('kg');

      const invalid = await patch('/api/v1/auth/me/preferences').send({ weightUnit: 'stone' });
      expect(invalid.status).toBe(400);

      await patch('/api/v1/auth/me/preferences').send({ weightUnit: 'kg' });
    });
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
        authSubject: OTHER_AUTH_SUBJECT,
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
