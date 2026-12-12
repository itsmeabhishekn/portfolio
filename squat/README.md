# Squat

Isolated fitness tracking frontend. It does not share code, styles, or routing with the portfolio or htracker.

## Local development

Sign-in, Home, the upcoming workout, templates, the active session, and the Library (programs, workouts, and the exercise catalog) talk to the NestJS API. Progress (session history, personal records, strength and volume trends) and the Home recent-workout, PR, and streak cards fill in as you complete workouts.

Copy `.env.example` to `.env`. All three values are required, and the build fails without them. The Supabase URL and anon key are the portfolio's (`../.env.local`):

```text
VITE_API_BASE_URL=http://localhost:3001/api/v1
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY
```

Terminal 1:

```bash
cd squat-api
docker compose up -d
npx prisma migrate dev
npm run start:dev
```

Terminal 2:

```bash
cd squat
npm run squat:dev
```

Open `http://localhost:3000/squat/` (run `npm run dev` at the repo root) and sign in with Google. That is the portfolio's origin, so the session is shared with `/htracker/` and `/job-tracker/`; `http://localhost:5173/squat/` works too, with its own session. First sign-in creates your user only. Load a program from `squat-api`:

```bash
cd squat-api
npm run program:import -- --email you@example.com
```

## Freestyle workouts

Home → **Freestyle workout** starts a session outside the program: pick lifts from the catalog, add or remove lifts and sets as you go, and finish whenever you like. It counts towards history and records, and the program's next day stays where it was.

Deploy `squat-api` before the frontend: the app asks for the open session on every page, which older API versions cannot answer.

## Sign-in

Squat uses the portfolio's Supabase project, the same login as the habit tracker and job tracker. All three apps live on one origin, so supabase-js stores one session for them: sign in to any app and you are signed in to all; signing out of one signs out of all. squat-api checks the Supabase access token on each request and creates the Squat user on first use.

Supabase → Authentication → URL Configuration → **Redirect URLs** must list:

```text
https://abhishekn.dev/squat/
http://localhost:3000/squat/
http://localhost:5173/squat/
```

Google is configured once, as a Supabase auth provider. Squat has no Google client ID of its own.

The read-only demo is separate: squat-api issues a 2-hour demo token, which takes priority over the Supabase session while the demo is open.

## Production build

The build bakes `VITE_API_BASE_URL`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` into the bundle, so set them in `squat/.env.production` or the build environment. The output is copied to `out/squat/` after the Next.js export so `/squat/` is served from the same site.

The API must be reachable over HTTPS from the deployed origin. A browser on an `https://` page will not call an `http://` API.
