# Squat API

NestJS + PostgreSQL backend for Squat. Independent from the Vite frontend in `squat/`.

This phase delivers the first vertical slice:

`upcoming workout → workout template → start/resume session → fetch session`

## Architecture

Modular NestJS monolith:

- `current-user/` — temporary development-user abstraction (replace later with real auth)
- `workouts/` — planned programs/workouts
- `workout-sessions/` — performed sessions
- `database/` — Prisma access
- `health/` — liveness + database check

Controllers handle HTTP. Services own business rules and ownership checks. Prisma is not used from controllers.

## Prerequisites

- Node.js 22+
- Docker

## Environment

Copy `.env.example` to `.env`. Required variables:

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `PORT` | HTTP port (default `3001`) |
| `CORS_ORIGINS` | Comma-separated allowed origins |
| `NODE_ENV` | `development` / `test` / `production` |
| `SUPABASE_URL` | The portfolio's Supabase project; its access tokens sign users in |
| `SUPABASE_JWT_SECRET` | Optional. Only for a project on the legacy shared JWT secret |
| `SESSION_JWT_SECRET` | Signs the read-only demo tokens (32+ characters) |
| `POSTGRES_USER` | Docker Postgres user (local default `squat`) |
| `POSTGRES_PASSWORD` | Docker Postgres password |
| `POSTGRES_DB` | Docker Postgres database name |
| `POSTGRES_PORT` | Host port mapped to Postgres (default `5433`) |

The process fails at boot if any required variable is missing.

## Local PostgreSQL

```bash
docker compose up -d
```

Postgres is published on `localhost:5433` to avoid clashing with a local server on `5432`. A `squat_test` database is also created for tests.

## Migrations

```bash
npx prisma migrate dev
```

The first migration creates the relational schema. The second adds a partial unique index (Prisma cannot express `UNIQUE (...) WHERE status = 'IN_PROGRESS'`) plus check constraints for rep ranges, set numbers, and RPE. The fourth replaces `password_hash` with a unique `google_sub`, later renamed `auth_subject` when sign-in moved to Supabase.

There is no automatic seed. Users are created by Google sign-in with no workouts attached. `GET /workouts/upcoming` returns 404 until that user has a program. Test fixtures live in `test/fixtures/` and are excluded from the production build.

The shared exercise catalog is `data/exercises/taxonomy.json`. Load it before the program (it is global, not per-user):

```bash
npm run exercises:import
```

On the API host:

```bash
./scripts/import-exercises-prod.sh
```

To attach the personal split after you have signed in once.

On a machine with Node (local):

```bash
npm run program:import -- --email you@example.com
```

On the API host (no Node required):

```bash
./scripts/import-program-prod.sh you@example.com
```

The program catalog is `data/programs/hypertrophy-stability.json`. Edit that file and re-run the command. Unused templates are replaced in place. If the program already has sessions, the importer writes a new active version and leaves history on the old one. It never creates a user. Program import will not overwrite taxonomy rows that already exist by name.

## Run

```bash
npm install
npm run start:dev
```

API: `http://localhost:3001`  
Health: `http://localhost:3001/health`  
Swagger: `http://localhost:3001/api/docs`

## API

Product routes are prefixed with `/api/v1`. Health and Swagger are not.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Process + database check |
| `GET` | `/api/v1/auth/me` | The authenticated user |
| `GET` | `/api/v1/exercises` | Shared exercise catalog |
| `GET` | `/api/v1/exercises/:exerciseId` | One catalog exercise |
| `GET` | `/api/v1/programs` | Programs for the current user |
| `GET` | `/api/v1/programs/:programId` | One program and its workout templates |
| `GET` | `/api/v1/workouts` | Workout templates on the active program |
| `GET` | `/api/v1/workouts/upcoming` | Next planned workout for the current user |
| `POST` | `/api/v1/workouts/upcoming/skip` | Skip the queued rotation day and clear any day chosen for today (abandons an open session; does not complete it) |
| `POST` | `/api/v1/workouts/upcoming/choose` | Train a different day today; queued day stays. Abandons an open session. |
| `GET` | `/api/v1/workouts/:workoutId` | Workout template (prescription only) |
| `GET` | `/api/v1/workouts/:workoutId/sessions/in-progress` | Active session, or 404 |
| `POST` | `/api/v1/workouts/:workoutId/sessions` | Start or resume a session. Starting one abandons any other open session. |
| `GET` | `/api/v1/workout-sessions/in-progress` | The open session, program day or freestyle, or 404 |
| `POST` | `/api/v1/workout-sessions/freestyle` | Start an empty freestyle session or resume the open one. Abandons an open program day. |
| `POST` | `/api/v1/workout-sessions/:sessionId/exercises` | Freestyle only: add catalog lifts (`exerciseIds`) |
| `DELETE` | `/api/v1/workout-sessions/:sessionId/exercises/:sessionExerciseId` | Freestyle only: remove a lift with no logged sets |
| `POST` | `/api/v1/workout-sessions/:sessionId/exercises/:sessionExerciseId/sets` | Freestyle only: add a set |
| `DELETE` | `/api/v1/workout-sessions/:sessionId/sets/:setId` | Freestyle only: remove an unlogged set |
| `POST` | `/api/v1/workout-sessions/:sessionId/resume` | Reopen a session finished in the last 12 hours. Its program day is queued again; any other open session is abandoned. |
| `POST` | `/api/v1/workout-sessions/:sessionId/discard` | End an open session without saving it |
| `GET` | `/api/v1/workout-sessions/:sessionId` | Performed session graph |
| `PATCH` | `/api/v1/workout-sessions/:sessionId/sets/:setId` | Log, edit, or reopen (`completed: false`) a set |
| `PATCH` | `/api/v1/workout-sessions/:sessionId/exercises/:sessionExerciseId` | Skip, un-skip, or swap a lift (swap only before a set of it is logged) |
| `POST` | `/api/v1/workout-sessions/:sessionId/complete` | Finish an in-progress session |
| `GET` | `/api/v1/progress/history` | Completed sessions, newest first: duration, sets, volume |
| `GET` | `/api/v1/progress` | Personal records (best Epley e1RM per lift), per-lift strength and volume series, latest record |

Successful product responses are wrapped as `{ "data": ... }`. Errors use `{ statusCode, message, error }`.

Workout templates use `notes` (matching the existing frontend domain) rather than a separate `description` field. Program still has `description`.

## Tests

```bash
npm test
npm run test:e2e
```

E2E tests expect Postgres to be running.

## Production deploy

On the API host, from the repo root:

```bash
./scripts/deploy-api.sh
```

That fast-forwards `git pull`, runs `prisma migrate deploy`, rebuilds the API
image, and waits until `http://127.0.0.1:3001/health` is ok. It does not upload
the frontend; that is still `scripts/deploy-s3.sh`. Set `SKIP_PULL=1` to rebuild
the current checkout without pulling.

`Dockerfile` builds two targets. `runner` carries production dependencies plus the
generated Prisma client. `migrator` keeps devDependencies so `prisma migrate deploy`
runs the CLI version pinned in `package-lock.json` instead of one that `npx` fetches
from the registry at run time.

Create `.env` on the host with the production `DATABASE_URL` before the first
deploy. The equivalent compose commands, if you ever need them by hand:

```bash
docker compose -f docker-compose.prod.yml run --rm --build migrate
docker compose -f docker-compose.prod.yml up -d --build
```

Migrations are a separate step on purpose. Running them from the app container's
entrypoint would let several replicas migrate concurrently.

Never use `prisma migrate dev` or `prisma db push` against the production database.
To inspect state without applying anything:

```bash
docker compose -f docker-compose.prod.yml run --rm migrate npx --no-install prisma migrate status
```

The API port is published on `127.0.0.1` only. Serve it publicly through a reverse
proxy that terminates HTTPS, and set `CORS_ORIGINS` to the deployed frontend origin
(for this project: `https://abhishekn.dev`). A trailing path such as `/squat/` is not
part of the origin. Restart the container after changing `.env`.
HTTPS is not optional in production: a browser on an `https://` page will refuse to
call an `http://` API, and the session token would otherwise cross the network in
clear text.

`.env` on the host needs `SUPABASE_URL` and `SESSION_JWT_SECRET` alongside
`DATABASE_URL` (plus `SUPABASE_JWT_SECRET` on a legacy-secret project). None
belongs in the image or in Git.

## Database design

Templates (planned):

`User → Program → Workout → WorkoutExercise → Exercise`

Performed work:

`User → WorkoutSession → SessionExercise → Set`

A **freestyle** session is built lift by lift, outside the program. Its `workout_id` is null, and so is each lift's `workout_exercise_id`. Lifts start with 3 sets of 8–12 and 90 seconds' rest (`src/workout-sessions/freestyle.ts`), with weights from the last time the lift was logged. Finishing needs one logged set, drops everything unlogged, and leaves the program rotation where it was.

`Set` stores performed weight/reps/RPE only. Planned reps live on `WorkoutExercise`.

A partial unique index enforces **at most one `IN_PROGRESS` session per user** at the database level:

```sql
UNIQUE (user_id) WHERE status = 'IN_PROGRESS'
```

Prisma cannot express that constraint, so it is added in SQL. Starting a workout abandons any other open session in the same transaction, so none is left in progress forever. Session creation still checks for an existing row first, and a unique-violation race resumes the winner when it is the same workout, or returns 409 otherwise.

## Authentication

Squat signs in through the portfolio's Supabase project, the login shared with the habit tracker and job tracker. There are no passwords and no Squat-specific sign-in endpoint.

```text
frontend → Supabase (Google) → access token, kept fresh by supabase-js
                                   ↓
                   Authorization: Bearer <token> on every request
                                   ↓ verified server-side
                    find or create User by auth_subject (Supabase user id)
```

`SupabaseTokenService` verifies each token with `jose`: signature against the project's published signing keys (`/auth/v1/.well-known/jwks.json`, cached), or the legacy shared secret when `SUPABASE_JWT_SECRET` is set; issuer `${SUPABASE_URL}/auth/v1`; audience and role `authenticated`; expiry. Anonymous users and tokens without an email are refused.

Identity is keyed on the Supabase user id, never on email. Email and display name are refreshed from the token on each request. If the incoming email already belongs to another row, the stored profile is left alone, with one exception: a row from the Google sign-in era (its `auth_subject` is a numeric Google subject) is handed to a Supabase user with the same email, and only when Supabase's `app_metadata` says the login came from Google, so Google has verified the address.

`JwtAuthGuard` runs globally. It sends a token whose issuer is the Supabase project to `SupabaseTokenService`; anything else must be a demo token. Every request reads the user from the database, so deleting an account revokes it immediately. `@Public()` opts a route out; only `POST /auth/demo` and health use it. Protected routes return 401 when the header is missing, malformed, expired, or not verified, and for Squat's own 30-day tokens from before the switch.

Ownership is unchanged: services take `currentUserId` from `request.user` and scope every query by it. Never send a user ID in a request body — `forbidNonWhitelisted` rejects it.

Rotating `SESSION_JWT_SECRET` ends open demo sessions only.

## First sign-in

A new Supabase identity creates a `User` row on its first request. Programs, workouts, and sessions are not created automatically. Import a catalog onto that user with `npm run program:import`.

## Intentionally not in this phase

JWT, OAuth, history/progress APIs, Redis, queues, HTTPS termination, and load tests.

## Public read-only demo

`POST /api/v1/auth/demo` signs a visitor in to a seeded demo account with a
2-hour token carrying `scope: "demo"`. `JwtAuthGuard` refuses every non-GET
request made with that token (`403`), so no endpoint can forget the rule.
The endpoint answers `404` unless the demo is switched on and seeded.

```bash
npm run demo:seed            # creates/rebuilds demo@abhishekn.dev with 6 weeks of history
# on the EC2 host (no Node there):
# docker compose -f docker-compose.prod.yml --profile import run --rm --build seed-demo
# then set DEMO_ENABLED=true in .env and restart the API
```

The seed is idempotent: it wipes and rebuilds only the demo user's programs and
sessions, in one transaction. The frontend opens the demo from
`/squat/login?demo=1` or the "Explore the demo" button.
