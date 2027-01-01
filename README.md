# Portfolio site

Next.js static export served from S3 + CloudFront (`npm run deploy:s3`). Private tools live next to the portfolio:

- `/htracker/` – habit tracker (Supabase)
- `/job-tracker/` – job application board with a daily crawler (Supabase + GitHub Actions), described below
- `/watch/` – film and series log with recommendations (Supabase + TMDB), described below
- `/squat/` – separate Vite app with its own API (`squat/`, `squat-api/`)

## Habit tracker accounts

Each account on the allowlist gets its own private board: nobody sees another account's habits, tasks or devices. Run `supabase/migrations/20261217090000_htracker_more_accounts.sql` once, then add people in the SQL editor (no redeploy needed):

```sql
insert into public.htracker_allowlist (email) values ('name@gmail.com');
```

They don't get the job tracker, which can send email from your Gmail. That needs `job_tracker = true` on their row, and `NEXT_PUBLIC_HTRACKER_ALLOWED_EMAIL` still names the one account its page opens for.

## Habit widget (iPhone)

A Home and Lock Screen widget that runs in the Claude app (iOS 26.4 or later). Its source is in `ios-widget/`, and it is published as a private Claude artifact. It shows the day's numbers and never signs in: it asks for a code, and you approve that code at `/htracker/`.

1. Run `supabase/migrations/20261216110000_htracker_widget_devices.sql` in the SQL editor.
2. Deploy the function before adding the widget: iOS refuses a widget whose requests fail. It has no secrets to set. Deploy it again after changing the rules in `src/htracker/lib/` that it shares with the site (`stats.ts`, `schedule.ts`, `dates.ts`, `load.ts`).
   ```bash
   npx supabase functions deploy habit-widget --no-verify-jwt
   ```
3. Deploy the site, add the widget from the Claude app, and tap Connect on it.

## Watch log

`/watch/` asks "have you seen this?" one title at a time and builds a watch history from the answers. Everything is in `src/watch/`, plus one Edge Function and one table. It has no tab and is not on `/apps/`, because it is private. `/watch/?demo=1` runs on sample data.

- **Questions** start with famous titles in several languages, then follow the answers: sequels, the same director or lead, similar titles, and the languages that get a "seen". They keep changing subject: a director waits ten cards and a series five, each "not seen" weakens the tie that led to it, and the genres take turns in a random order. Every button ends the question for good. Skip is stored as `unseen` with `muted`, so it does not count as an answer. A film that TMDB lists twice is asked once, and answers from another device are loaded when the page is looked at again.
- **Dates** are only stored when given, in the details of a title. Older answers can also have a memory score in `viewings`; it is no longer asked.
- **Recommendations** are scored in the browser from genre, language, TMDB rating and ties to titles you liked. Crime thrillers get a head start, a row and a filter of their own (`isCrimeThriller`). No AI.
- **Never suggested:** Star Wars, Marvel, DC and other Hollywood superheroes (`src/watch/lib/unwanted.ts`).
- **Rewatches** need both a date and a memory score, so only titles from when the score was asked come up. That is 2 years after a title you loved and 4 years after one you liked (`REWATCH_YEARS`), sooner if you barely remember it and later if you remember every scene. Disliked titles never do.
- **Seen it?** also shows the story, rating, cast, where it streams, and reasons for and against a title: the published lists it is on, and how you rated its genres (`reasonsFor`).
- **New** shows films from the last six months that stream in India, in Malayalam, Tamil, Hindi and English, with the services (JustWatch data through TMDB) and TMDB ratings.
- **Lists** has the critics' poll of Sight and Sound, the winners at Cannes and of India's National Film Awards (`src/watch/lib/list-data.ts`), and TMDB's best rated films. A tick marks a film as watched.
- **Series** are tracked by season. TMDB is asked again after 14 days, so new seasons show up.

The rules are in `src/watch/lib/engine.ts`. Tests:

```bash
node --test src/watch/lib/engine.test.mjs src/watch/lib/tint.test.mjs src/watch/lib/unwanted.test.mjs supabase/functions/watch-titles/tmdb.test.ts
```

Setup:

1. Run `supabase/migrations/20261229090000_watch_log.sql`, then `20270101090000_watch_okay_rating.sql`, in the SQL editor. Accounts with `job_tracker = true` get access; the file shows how to invite others.
2. Supabase → Authentication → URL Configuration → Redirect URLs: add `https://abhishekn.dev/watch/` and `http://localhost:3000/watch/`.
3. Get a free key at [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) (non-commercial use), then:
   ```bash
   npx supabase secrets set TMDB_API_KEY=<key>
   npx supabase functions deploy watch-titles
   ```
4. Deploy the site with `npm run deploy:s3`.

## Job tracker

Every morning at 03:00 IST a crawler looks for new jobs that fit the search profile, scores them, adds company details, and puts them on a Kanban board at `/job-tracker/`.

```
GitHub Actions (started by Supabase pg_cron at 03:00 IST, or "Run crawl now")
  └─ job-crawler/ (Node, TypeScript)
       sources ─► filter + score + dedupe ─► Supabase (service role) ─► enrich companies
                                                   │
/job-tracker/ (static page, anon key + your login, RLS) ◄── realtime updates
  └─ "Run crawl now" ─► Edge Function job-crawl-trigger ─► GitHub workflow_dispatch
```

**Why GitHub Actions and not a Supabase Edge Function for the crawl:** a polite crawl (robots.txt, 2 s between requests per domain) across ten sources takes several minutes, longer than an Edge Function may run. The site is a static export, so it has no server of its own. The EC2 free-tier box already runs squat-api and Postgres. Actions is free here (public repo, standard runners). No source needs a browser, so Playwright is not installed. Only the small "Run crawl now" trigger runs as an Edge Function, because the browser must never hold a GitHub token.

### Setup (once)

1. **Database.** Apply the `job_*` files in `supabase/migrations/`, starting with `20261208090000_job_tracker.sql` (`npx supabase db push`, or paste it into the SQL editor). It reuses `htracker_allowlist`: your Google email must be in it, with `job_tracker = true` (see `src/htracker/schema.sql`). Optional demo rows: `supabase/seed/job_tracker_demo.sql`.
2. **Auth redirect.** Supabase → Authentication → URL Configuration → Redirect URLs: add `https://abhishekn.dev/job-tracker/` (and `http://localhost:3000/job-tracker/` for dev).
3. **GitHub secrets** (repo → Settings → Secrets and variables → Actions):
   | Secret | Value |
   |---|---|
   | `SUPABASE_URL` | `https://<project>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → service_role. Server-side only; never in `NEXT_PUBLIC_*`. |
   | `JOB_TRACKER_USER_ID` | Your user id (Authentication → Users) |
   | `TAVILY_API_KEY` | Optional. Finds company websites and hiring emails ([app.tavily.com](https://app.tavily.com), 1,000 free searches a month). |

   Optional repo *variable* `CRAWL_CONTACT` (e.g. your GitHub profile URL) is added to the crawler's User-Agent.
4. **"Run crawl now" button.** Create a fine-grained GitHub token: only this repository, permission *Actions: Read and write*. Then:
   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase secrets set GITHUB_DISPATCH_TOKEN=<token> GITHUB_REPO=itsmeabhishekn/portfolio \
     ALLOWED_ORIGINS=https://abhishekn.dev,http://localhost:3000
   npx supabase functions deploy job-crawl-trigger
   ```
   Optional secrets: `GITHUB_WORKFLOW` (default `job-crawl.yml`), `GITHUB_REF` (default `main`).
5. **Morning schedule.** Follow the comment at the top of `supabase/migrations/20261213110000_job_crawl_schedule.sql`: store the GitHub token in Supabase Vault, then run the file.
6. **Site.** No new env vars: the page uses the existing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `NEXT_PUBLIC_HTRACKER_ALLOWED_EMAIL`. Deploy as usual with `npm run deploy:s3`.

### How the daily run works

1. Supabase `pg_cron` starts `.github/workflows/job-crawl.yml` at 03:00 IST. A backup at 05:30 does nothing if a crawl already finished. GitHub's own schedule is only a last resort: it has started 11 to 15 hours late. The board's button dispatches the same workflow with a `run_id` and, optionally, `days`.
2. `job-crawler/src/main.ts` loads your row from `job_profile` and marks the `crawl_runs` row `running`.
3. All enabled adapters run in parallel. Every request goes through `src/http/polite-fetch.ts`: it checks robots.txt, waits 2 s between requests to the same domain, and sends an honest User-Agent (`job-tracker-bot/1.0`). If robots.txt disallows a URL, or a site answers 403/429, the source (or that company) is skipped and recorded in `crawl_runs.errors`. One failing source never stops the run.
4. Jobs are filtered (excluded companies, irrelevant titles, other cities), scored, and deduped on `normalised company | title | location`. New jobs are inserted. Known jobs only get crawler-owned fields refreshed, so **your status, notes, applied and follow-up dates are never overwritten**.
5. Up to 30 new or stale (30+ days) companies are enriched, best matches first, then the run is closed with per-source counts. The board updates live through Supabase Realtime.

### Application emails

The **Ready to send** tab drafts an email for every open job with a published address (in the post, or found for the company). You edit, skip or approve. Approved emails go out through Gmail, and the job moves to Applied.

- `src/job-tracker/lib/drafts.ts` builds the drafts in the browser. A row in `application_emails` exists only once you edit, skip or approve one. One draft per address and company, for the best match.
- A draft starts unticked when something needs your eyes: a general inbox, a likely typo, several addresses, or a post that asks for salary or a subject line.
- Every email says you can join immediately. Your pay (the "Your salary" boxes in this tab) is added only when the post asks for it; a post that states its own offer does not count.
- `pg_cron` calls the `send-applications` Edge Function every 2 minutes while India or Sydney is in office hours. `rules.ts` decides per email: weekdays 9:30 to 18:00 local time where the job is (Sydney time for jobs in Australia, India time for the rest), 10 to 20 minutes apart across both, at most 10 a day for each, the same address at most once in 7 days.
- An email that may already have gone out is never retried. A setup problem (expired sign-in, missing resume) switches sending off and leaves the queue alone.
- Resumes are `public/Abhishek_N_Backend.pdf` and `public/Abhishek_N_Full_Stack.pdf`, read from the live site.

Setup:

1. Run `supabase/migrations/20261213120000_job_application_emails.sql` and `20261213130000_job_profile_salary.sql` in the SQL editor, then deploy the site.
2. In [Google Cloud](https://console.cloud.google.com), create a project and enable the **Gmail API**. Under Google Auth Platform, choose External, and under Audience press **Publish app**: while it says Testing, the sign-in expires after 7 days. Then create a client of type **Desktop app** and download its JSON.
3. Sign in once. Google warns that the app is not verified, because it is your own: Advanced → continue.
   ```bash
   node scripts/gmail-auth.mjs ~/Downloads/client_secret_XXXX.json
   npx supabase secrets set --env-file .env.gmail && rm .env.gmail
   npx supabase functions deploy send-applications --no-verify-jwt
   ```
4. On the board, open a draft and press **Send a test to me**. Then turn sending on.

Tests: `node --test supabase/functions/send-applications/rules.test.ts`

### Not a fit

Moving a job to **Not a fit** asks for a reason and an optional comment (`jobs.unfit_reasons`, `unfit_comment`). Those jobs leave the board and sit in their own view. The stored status is still `not_interested`.

`job-crawler/src/core/fit-rules.ts` does the same for new jobs that are women-only, internships/fresher roles, or say they are closed. They are saved with `unfit_auto = true` and the wording that matched, never dropped. Rules run once, when a job is first saved, so a job you move back to New stays there.

To find the next rule worth writing:

```sql
select reason, unfit_auto, count(*), array_agg(distinct unfit_comment) as comments
from jobs, unnest(unfit_reasons) as reason
where status = 'not_interested'
group by reason, unfit_auto
order by count(*) desc;

-- Rules that were wrong: caught automatically, then moved back by you.
select title, unfit_reasons, unfit_comment from jobs where unfit_auto and status <> 'not_interested';
```

A manual run is refused while another is queued or running, or within 10 minutes of the last one. A run GitHub never picked up is marked failed after 30 minutes.

**What gets opened.** Listings are filtered by title, stack and city before any job page is opened. Cutshort, Shine and Instahyre are then read from newest to oldest, stopping after 8 posts in a row that are too old. Each source stops opening pages after 15 minutes and keeps what it found.

**Age.** Only posts from the last 6 days are fetched (*Settings → Posts from the last*; "Run crawl now" can use another number for one run). Jobs still in New with no notes, follow-up or fit-rule history are **deleted** once the post is over 7 days old and has been on the board for 3 days. Everything else stays.

### Scoring (0–100, reasons saved on each job)

| Part | Points | Rule |
|---|---|---|
| Skills | 35 | Share of the post's skills that you have (learning skills count half; at most 6 counted) |
| Title | 15 | Title contains a keyword; **−25** if it names another specialism (Java, QA, DevOps…) and none of your core skills |
| Location | 30 | Your city or remote (India/global) 30 · remote for another region 10 · elsewhere in Kerala 15 · unknown 10 · other city 0 (dropped) |
| Experience | 20 | Overlaps your range 20 · one year off 10 · further 0 · not stated 10 |

Jobs under `min_score` (40) are hidden by default; the slider shows them.

### Semantic matching

After saving, the crawler pairs lines of each job post with the closest piece of my own work (`src/data/portfolio.ts` highlights and `src/data/case-studies.ts`), up to three pairs per job. The embedding model (`bge-small-en-v1.5`, about 34 MB) runs on the Actions runner, so there is no API key or cost, and no job or resume text is sent to an AI provider.

Results go to `job_semantic_matches` (apply `supabase/migrations/20261212090000_job_semantic_matches.sql` first). The job drawer shows the pairs under "Your relevant work"; `match_score` is unaffected. If this step fails, the run still succeeds and the reason is in `errors.semantic`.

`similarity` is stored for comparison only: on a first sample of 37 jobs it ranked them far worse than the rules above. The useful output is `matches`. To compare with what you did with each job:

```sql
select j.status, m.rule_score, m.similarity, j.title, m.matches
from job_semantic_matches m join jobs j on j.id = m.job_id
order by j.status, m.rule_score desc;
```

`npm run crawl:dry` prints the pairs without saving anything.

### Enrichment rules

- **Website / careers page:** taken from the job post (Technopark, JSON-LD, ATS, careers page). Otherwise one Tavily web search per company (`TAVILY_API_KEY`), accepted only when the domain matches the company name. Without the key it tries DuckDuckGo, which often answers bots with a check page; the crawler then stops searching for that run and notes it in `errors.enrichment`.
- **LinkedIn is never fetched.** The company page URL is saved only if it appears on the post or the company's site. The drawer shows LinkedIn and Google *search links* (recruiter, HR, engineering manager) for you to open.
- **Email:** only addresses printed on the job post, or an address on the company's own domain, shown in a search result or on its home, about, careers or contact page: a hiring one (careers@, hr@, jobs@, recruit…, talent…), else the front desk (info@, contact@). Addresses are never guessed. The page an address came from is stored in `contact_email_source`.
- **Size, industry, HQ:** from the home and about pages when they state them.

### Sources

| id | What it reads |
|---|---|
| `infopark` | infopark.in job search (the JSON its own search box calls), then each detail page |
| `technopark` | technopark.in `/api/paginated-jobs` plus the detail page's Inertia JSON |
| `cutshort` | `sitemap_jobs.xml` (recent, slug matches keyword and place), then JSON-LD on `/job/` pages. robots.txt blocks `/view/j/`, `/vj/` and `/apply/`, which are never requested. |
| `instahyre` | public `/api/v1/job_search` by skill. Its location filter is ignored, so results are filtered locally. Details come from JSON-LD. |
| `shine` | shine.com job sitemaps (recent, slug matches your stack or a keyword plus one of your places), then JSON-LD on the job pages, newest first |
| `himalayas` | public search API for remote jobs open to India (and Australia, when your locations include a place there), one search per keyword. robots.txt disallows `page=`, so only the first 20 results of each are read. |
| `adzuna` | Off: Adzuna's job search API needs a paid plan (a new account gets 25 test calls). The adapter is kept; to use it, add `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` as GitHub secrets and tick Adzuna in *Settings*. |
| `seek-alerts` | Seek's job alert and recommendation emails, read from the Gmail account that gets them. Seek's site is never opened: each job is the title, company, place, pay and bullet points the email shows, with its link to the ad. Searches only for mail from Seek, over the same days as the crawl. Engineering titles are kept even without a matching skill, since the email has no full ad. Setup below. |
| `greenhouse`, `lever`, `ashby` | public job board APIs for watchlist entries with `ats` + `slug` |
| `careers` | watchlist careers pages: hands off to an embedded Greenhouse/Lever/Ashby board if there is one, else reads JSON-LD, else follows job-looking links |

**Seek alerts setup.** On Seek, save searches (for example "Node.js developer" in Sydney NSW, "Backend developer" in Newcastle, Maitland & Hunter NSW) with daily email alerts on. Then, with the same Google client as the email sending (add the account under Audience → Test users if Google asks), sign in as the account that gets the alerts and store the result as GitHub secrets:

```sh
node scripts/gmail-auth.mjs ~/Downloads/client_secret_XXXX.json --read-seek
```

Add the three lines of `.env.seek-gmail` as repository secrets (GitHub → Settings → Secrets and variables → Actions, one secret per line, name before the `=`, value after), then delete the file.

Google asks for read access to that mailbox (it has no narrower read permission). The crawler uses it only for the search `from:seek.com.au`.

Not used: Seek blocks job pages and its search API in robots.txt and answers automated requests with 403 (its job alert emails are read instead: `seek-alerts`), Naukri and Foundit refuse bots, SmartRecruiters and Remotive disallow their APIs in robots.txt, and Hirist serves its listings only behind bot detection.

Edit keywords, skills, locations, experience, excluded companies, the watchlist and enabled sources in **Settings** on the board (stored in `job_profile`).

### Add a source

1. Create `job-crawler/src/sources/<id>.ts` exporting a `SourceAdapter`: `{ id, label, fetchJobs(ctx) }`. Return `RawJob[]`. Use only `ctx.http` (never `fetch` directly) so robots.txt and rate limits apply. Use `ctx.since` / `ctx.today` and `isFresh` for dates. Use `isRelevantTitle` to avoid fetching pages you will throw away. Use `ctx.warn()` for partial failures.
2. Register it in `job-crawler/src/sources/index.ts`, add it to `ALL_SOURCES` in `src/job-tracker/components/ProfileSettings.tsx` and `SOURCE_LABELS` in `src/job-tracker/lib/types.ts`, then tick it in Settings.
3. Save a trimmed real response in `job-crawler/test/fixtures/` and add a parser test.

### Local commands

```bash
cd job-crawler
npm install
npm test                 # parsers, dedupe, scoring, robots/rate limiting
npm run crawl:dry        # live crawl, prints scored jobs, writes nothing (no keys needed)
ONLY_SOURCES=technopark npm run crawl:dry
cp .env.example .env     # fill in the keys, then:
npm run crawl:local      # real run against Supabase
```

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Throttle Club

The game lives in the `throttle/` submodule (github.com/itsmeabhishekn/Throttle-club) and is served at `/throttle/`: `npm run build` writes a minified copy to `out/throttle/` (`scripts/throttle-build.sh`). After cloning, run `git submodule update --init throttle` once.

**Rooms (multiplayer and voice).** The room server is `throttle/server`, run on the API host next to squat-api. The game connects to `wss://api.abhishekn.dev/rooms`: Cloudflare, then nginx, then the container on `127.0.0.1:3002`. Voice goes between browsers; the server only passes on the messages that set it up.

One-time setup on the host:

1. The host needs read access to the Throttle-club repo to fetch the submodule (a read-only deploy key, or a public repo).
2. nginx: copy the two files from `deploy/nginx/`, include the snippet in the 443 server block of `/etc/nginx/sites-enabled/squat-api`, then reload:
   ```bash
   sudo cp deploy/nginx/cloudflare-realip.conf /etc/nginx/conf.d/
   sudo cp deploy/nginx/throttle-rooms.conf /etc/nginx/snippets/
   # in the listen 443 block, above "location / {":   include snippets/throttle-rooms.conf;
   sudo nginx -t && sudo systemctl reload nginx
   ```
   `cloudflare-realip.conf` makes nginx trust the visitor address only from Cloudflare's ranges (refresh it from cloudflare.com/ips if they change). squat-api does not use visitor addresses, so it is unaffected.

Deploy or update: `bash scripts/deploy-rooms.sh` on the host (pulls, fetches the submodule, rebuilds the container, waits for `/health`). Settings are in `deploy/throttle-rooms/docker-compose.yml`; the server's own README section (`throttle/README.md`, Multiplayer) lists them all.

Check from anywhere: `curl -i https://api.abhishekn.dev/rooms` answers 404 from the room server, not squat-api (it only speaks WebSocket); on the host, `curl 127.0.0.1:3002/health` gives the number of rooms and riders.

**Sign-in (saved progress).** Riders can sign in with Google to keep their settings, credits, bikes and best scores in Supabase. Playing without signing in still works and saves on the device. `scripts/throttle-build.sh` puts the portfolio's `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` into the game page as `window.SUPABASE`; without them the game builds with no sign-in. The game shares the Supabase session with the site's other apps.

One-time setup in Supabase:

1. Run `supabase/migrations/20261224100000_throttle_profiles.sql` in the SQL editor (or `npx supabase db push`). It makes `throttle_profiles`, one row per rider, which only that rider can read or change.
2. Authentication → URL Configuration → Redirect URLs: add `https://abhishekn.dev/throttle/` and `https://www.abhishekn.dev/throttle/`.
3. Authentication → Sign In / Providers: Google is already on for the other apps. "Allow new users to sign up" must be on, because any Google account can sign in to the game. The habit and job trackers still let in only their allowlists.

4. Run `supabase/migrations/20261225100000_throttle_track_board.sql` the same way for the Apex Park record board. Only signed-in riders can see it, race the record or hand in a lap. Until it is run, the game says the board is not open yet.

Riders delete their own save from the game (Settings → Account → Delete my saved data). Their laps on the record board go with it.

## Monitoring

Logs, metrics, alerts and uptime checks for the crawler, the news digest and the
edge functions, on Grafana Cloud's free tier with OpenTelemetry. Off until the
`OTEL_EXPORTER_OTLP_*` secrets are set. Setup and the alert list:
[observability/README.md](observability/README.md).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
