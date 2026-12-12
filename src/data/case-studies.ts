/**
 * Case studies shown on the home page and at /projects/<slug>/.
 *
 * Every number here is either from the resume (industry work) or checkable in
 * this repository (personal products). Keep it that way: interviewers ask.
 */

export type DiagramNode = { name: string; detail?: string };
export type DiagramLayer = { label: string; nodes: DiagramNode[] };

export type Decision = {
  title: string;
  /** What was chosen and why. */
  body: string;
  /** What it costs. Saying this out loud is what makes it a decision. */
  tradeoff: string;
};

export type CaseStudy = {
  slug: string;
  title: string;
  kind: "Personal product" | "Freelance" | "This website";
  tagline: string;
  /** The one idea worth reading the write-up for. Shown on the home page. */
  hook: string;
  summary: string;
  role: string;
  stack: string[];
  /** Short, verifiable facts for the stat strip. */
  facts: { value: string; label: string }[];
  links: { demo?: string; live?: string; source?: string };
  problem: string;
  architecture: DiagramLayer[];
  decisions: Decision[];
  highlights: string[];
  next: string[];
  /** Topics I'm happy to go deep on in an interview. */
  askMeAbout: string[];
  /** Where this connects to industry experience. */
  fromWork?: string;
};

export const caseStudies: CaseStudy[] = [
  {
    slug: "squat",
    title: "Squat: workout tracker API",
    kind: "Personal product",
    tagline: "NestJS + PostgreSQL API behind a mobile-first training log.",
    hook: "Rules live in PostgreSQL, not just the service, so two tabs can never corrupt a workout session.",
    summary:
      "A modular NestJS API for programs, live workout sessions and progress, signed in through the same Supabase login as my other apps, with invariants enforced in PostgreSQL and a read-only demo enforced by the server.",
    role: "Sole engineer: schema, API, auth, frontend, deployment",
    stack: ["NestJS", "TypeScript", "PostgreSQL", "Prisma", "Supabase Auth", "JWT (jose)", "Docker", "AWS EC2", "S3", "CloudFront", "Jest", "Swagger"],
    facts: [
      { value: "19", label: "REST endpoints across 6 modules" },
      { value: "89", label: "unit tests, plus e2e suite" },
      { value: "9", label: "Prisma migrations" },
      { value: "403", label: "on any write from a demo token" },
    ],
    links: { demo: "/squat/login?demo=1", live: "/squat/" },
    problem:
      "I wanted a training log that follows a rolling program (finish a workout, the next one comes up) and records every working set, without trusting the client to keep the data consistent. Two people, or two tabs, should never be able to corrupt a session.",
    architecture: [
      {
        label: "Client",
        nodes: [
          { name: "React SPA (Vite)", detail: "Served from S3 behind CloudFront" },
          { name: "CloudFront Function", detail: "Rewrites /squat/* deep links to the SPA shell" },
        ],
      },
      {
        label: "API (NestJS on EC2, Docker)",
        nodes: [
          { name: "Global JWT guard", detail: "Verifies the Supabase token, loads the user per request; refuses demo writes" },
          { name: "Controllers", detail: "HTTP only: validation via DTOs" },
          { name: "Services", detail: "Business rules and ownership checks" },
          { name: "Response envelope + exception filter", detail: "One { data } / error shape" },
        ],
      },
      {
        label: "Data",
        nodes: [
          { name: "PostgreSQL", detail: "Partial unique index, CHECK constraints" },
          { name: "Prisma", detail: "Migrations, typed queries; never called from controllers" },
        ],
      },
    ],
    decisions: [
      {
        title: "One login across my apps: verify Supabase's token, own the user",
        body: "Squat, the habit tracker and the job tracker share one Supabase project, and they all run on one domain, so signing in once signs you in everywhere. The API verifies each Supabase access token against the project's published signing keys (issuer, audience, expiry) and finds or creates its own user row by the Supabase user id. A user's data stays in Squat's PostgreSQL, and the guard reads the user on every request, so deleting an account cuts access immediately.",
        tradeoff: "The API depends on Supabase's keys (cached) and does one database read per request, in exchange for no auth code of its own and instant revocation.",
      },
      {
        title: "Put invariants in the database, not just the service",
        body: "A partial unique index allows only one in-progress session per user per workout, and CHECK constraints guard rep ranges, set numbers and RPE. Prisma can't express a partial index, so it lives in a hand-written migration.",
        tradeoff: "Some rules exist in two places (service and schema), but a race or a bug can't write bad rows.",
      },
      {
        title: "Enforce the public demo in the auth guard",
        body: "POST /auth/demo issues a 2-hour token with a demo scope. The global guard rejects any non-GET request carrying it with 403, before the user is even loaded. New write endpoints are covered automatically.",
        tradeoff: "Demo visitors can't try logging a set; a sandboxed copy per visitor would allow it, at far higher cost.",
      },
      {
        title: "Modular monolith over microservices",
        body: "One deployable with clear modules (auth, programs, workouts, workout-sessions, exercises, health). Sessions and programs share transactions, which would be a distributed-transaction problem across services.",
        tradeoff: "Modules scale together. Fine at this size; the boundaries make a later split straightforward.",
      },
    ],
    highlights: [
      "Rolling program: completing a workout advances the program; you can override or skip the upcoming workout.",
      "The process refuses to boot if any required environment variable is missing or malformed (validated with class-validator).",
      "Deploy script refuses to run with uncommitted changes, rebuilds the container on EC2 and waits on the /health endpoint, which checks the database.",
      "A seed script builds the demo account in one transaction: six weeks of history with progressive overload, deterministic on every run.",
    ],
    next: [
      "Rate limiting on the public auth endpoints.",
      "Structured logs with request IDs, shipped somewhere searchable.",
      "CI: run unit and e2e tests (against a throwaway Postgres) on every push.",
    ],
    askMeAbout: [
      "Why a partial unique index instead of a lock or a status check in code",
      "How the guard handles scopes, and why 404 (not 403) when the demo is off",
      "What breaks if two tabs log the same set",
      "How I'd split this into services, and why I haven't",
    ],
    fromWork:
      "Token-based authentication is the same problem I solved at ISPG; the NestJS module structure follows the charging-station backend I built at NeST Digital.",
  },
  {
    slug: "job-crawler",
    title: "Job crawler & application tracker",
    kind: "Personal product",
    tagline: "A daily crawler that collects, de-duplicates and scores backend roles.",
    hook: "One normalised key per role catches the same job posted under three different titles.",
    summary:
      "A scheduled crawler that pulls listings from 8 sources, normalises and de-duplicates them, scores each against my profile with explained reasons, enriches companies, and feeds a live Kanban board on Supabase.",
    role: "Sole engineer: crawler, scoring, schema, security rules, board",
    stack: ["Node.js", "TypeScript", "Cheerio", "PostgreSQL", "Supabase", "Row Level Security", "Edge Functions", "GitHub Actions", "Next.js"],
    facts: [
      { value: "8", label: "sources: job boards, ATS APIs, careers pages" },
      { value: "2s", label: "minimum gap per domain; robots.txt honoured" },
      { value: "03:00", label: "IST daily run, plus on-demand trigger" },
      { value: "49", label: "crawler tests on parsers, scoring, fetching" },
    ],
    links: { demo: "/job-tracker/?demo=1", live: "/job-tracker/" },
    problem:
      "Relevant backend roles in Kochi and Trivandrum are spread across tech-park boards, startup job sites and company ATS pages. Checking them by hand every day is slow, and the same role shows up three times with three different titles.",
    architecture: [
      {
        label: "Trigger",
        nodes: [
          { name: "GitHub Actions", detail: "Started by Supabase pg_cron at 03:00 IST; one run at a time" },
          { name: "“Run crawl now”", detail: "Board → Edge Function → workflow_dispatch with a run id" },
        ],
      },
      {
        label: "Pipeline (Node.js)",
        nodes: [
          { name: "Source adapters", detail: "Infopark, Technopark, Cutshort, Instahyre, Shine, Himalayas, Greenhouse, Lever, Ashby, careers pages" },
          { name: "Polite fetcher", detail: "Per-domain queue, robots.txt cache, timeouts" },
          { name: "Normalise → dedupe → score", detail: "Explained match score, 0-100" },
          { name: "Company enrichment", detail: "Website, size, public contact email with source" },
        ],
      },
      {
        label: "Storage & UI",
        nodes: [
          { name: "Supabase Postgres", detail: "RLS on every table; triggers keep history" },
          { name: "Realtime", detail: "Board updates as jobs land" },
          { name: "Next.js board", detail: "Kanban + table, filters, CSV export" },
        ],
      },
    ],
    decisions: [
      {
        title: "A de-duplication key, not fuzzy matching",
        body: "Company, title and location are normalised (\"Sr. Node JS Developer (Exp: 3-6 Yrs)\" → \"senior nodejs developer\", legal suffixes stripped from company names) and joined into a key with a unique constraint. Upserts on that key make re-runs idempotent.",
        tradeoff: "Two genuinely different roles with identical normalised titles at one site merge. Rare, and visible.",
      },
      {
        title: "Explainable scoring",
        body: "The score is the sum of weighted parts (skills 35, location 30, experience 20, title 15) and every part writes a human-readable reason. Off-track titles take a penalty. I can see exactly why a role ranked where it did, and tune it.",
        tradeoff: "Hand-tuned weights instead of a learned model, but there is no training data, and the reasons are the point.",
      },
      {
        title: "Be a polite crawler",
        body: "Each domain gets its own queue with a 2-second minimum gap, robots.txt is fetched and cached per origin, requests carry an identifying User-Agent, and hosts that block are skipped for the rest of the run.",
        tradeoff: "Runs take minutes, not seconds. It runs once a day, so that's fine.",
      },
      {
        title: "Security in the database",
        body: "Row Level Security on every table checks both ownership and an allowlist (a security-definer function). Status history is written by a trigger, so the browser never gets insert rights on it. The crawler uses the service key server-side only.",
        tradeoff: "Logic split between SQL and TypeScript, but a bug in the UI can't leak or forge data.",
      },
    ],
    highlights: [
      "Each crawl run records per-source counts, timings and errors; a failing source marks the run partial instead of failing it.",
      "Triggers stamp the applied date the first time a job moves to Applied, and log every status change.",
      "Watchlist of companies via public ATS APIs (Greenhouse, Lever, Ashby) alongside HTML scraping.",
      "Scoring, parsing and the fetcher are covered by fixture-based tests.",
    ],
    next: [
      "Alerting when a source returns zero jobs two days running (layout change).",
      "Move the per-source adapters behind a common contract test suite.",
    ],
    askMeAbout: [
      "How the dedupe key handles messy titles",
      "Why the score is explainable instead of ML",
      "Rate limiting and robots.txt: what “polite” means in code",
      "RLS policies and the security-definer allowlist",
    ],
    fromWork:
      "The cron and notification work at ISPG, and Kafka retry/backpressure design at Techgencia, shaped how runs handle partial failure.",
  },
  {
    slug: "habit-logs",
    title: "Habit Logs",
    kind: "Personal product",
    tagline: "A gamified habit tracker on Supabase with database-enforced access.",
    hook: "Row-level security in Postgres controls access, so there is no backend server to run or patch.",
    summary:
      "Daily habits with streaks, XP, levels and a consistency board. The browser talks to Supabase directly, so every rule that matters is a Row Level Security policy.",
    role: "Sole engineer",
    stack: ["Next.js", "React", "TypeScript", "Supabase", "PostgreSQL", "Row Level Security", "Google OAuth"],
    facts: [
      { value: "0", label: "backend servers: RLS is the API's access layer" },
      { value: "42", label: "days of check-ins loaded per view" },
      { value: "1", label: "allowlist shared with the job tracker" },
    ],
    links: { demo: "/htracker/?demo=1", live: "/htracker/" },
    problem:
      "I wanted a habit tracker that I'd actually open: quick to check off on a phone, rewarding enough to keep streaks going, and private without running a server for it.",
    architecture: [
      { label: "Client", nodes: [{ name: "Next.js (static export)", detail: "Supabase JS client in the browser" }] },
      {
        label: "Supabase",
        nodes: [
          { name: "Google OAuth", detail: "Session stored client-side" },
          { name: "RLS policies", detail: "Own rows only, and only if allowlisted" },
          { name: "Postgres", detail: "habits, checkins, allowlist" },
        ],
      },
    ],
    decisions: [
      {
        title: "No custom backend",
        body: "With RLS doing authorisation in Postgres, the anon key is safe to ship and the app is a static site. Nothing to deploy or patch.",
        tradeoff: "Business logic that needs secrets or cross-user work would need an Edge Function. None does, yet.",
      },
      {
        title: "Derive stats, don't store them",
        body: "Streaks, XP, levels and the consistency board are computed from check-ins on read, so there is nothing to keep in sync.",
        tradeoff: "More work per render; trivial at this data size.",
      },
    ],
    highlights: [
      "Drag-to-reorder, inline rename and delete for habits.",
      "Progress rings for today, the week and the month.",
    ],
    next: ["Weekly targets (3× a week) alongside daily habits."],
    askMeAbout: ["When RLS is enough and when you need a backend", "How streaks are computed"],
  },
  {
    slug: "delivery-management",
    title: "Delivery Management System",
    kind: "Freelance",
    tagline: "Freelance backend for a friend's logistics startup.",
    hook: "Services coordinate through Kafka events, so a slow consumer never blocks the producer.",
    summary:
      "An end-to-end delivery platform: a React frontend over Node.js microservices that coordinate through Kafka, with Redis caching and Dockerized services on AWS EC2.",
    role: "Freelance contributor: backend services and messaging",
    stack: ["Node.js", "Microservices", "Kafka", "Redis", "Docker", "AWS EC2", "React"],
    facts: [
      { value: "Kafka", label: "event-driven coordination between services" },
      { value: "Redis", label: "caching on hot read paths" },
      { value: "EC2", label: "Dockerized deployment" },
    ],
    links: {},
    problem:
      "A friend's early-stage logistics startup needed a delivery platform whose services could grow independently, so that one slow part wouldn't stall the rest.",
    architecture: [
      { label: "Client", nodes: [{ name: "React frontend" }] },
      { label: "Services", nodes: [{ name: "Node.js microservices", detail: "Decoupled, independently deployable" }] },
      { label: "Infrastructure", nodes: [{ name: "Kafka", detail: "Events between services" }, { name: "Redis", detail: "Cache" }, { name: "Docker on AWS EC2" }] },
    ],
    decisions: [
      {
        title: "Events between services, not synchronous calls",
        body: "Services coordinate through Kafka events rather than calling each other directly, so a slow or failed consumer doesn't block the producer.",
        tradeoff: "Eventual consistency: the UI has to cope with state that hasn't propagated yet.",
      },
    ],
    highlights: [
      "Applied the Kafka and Redis patterns from my product work to a greenfield system.",
    ],
    next: [],
    askMeAbout: ["Designing idempotent Kafka consumers", "What to cache, and how to invalidate it"],
    fromWork:
      "Builds directly on the Kafka event flows and Redis caching I shipped at Techgencia and NeST Digital.",
  },
  {
    slug: "this-website",
    title: "This website",
    kind: "This website",
    tagline: "Three apps, one repository, one static deployment.",
    hook: "Three separately built apps share one domain through a single function at the edge.",
    summary:
      "A Next.js static export, a separate Vite SPA and a NestJS API in one repo. Static files go to S3 behind CloudFront; the API runs in Docker on EC2.",
    role: "Sole engineer",
    stack: ["Next.js 16", "Vite", "NestJS", "AWS S3", "CloudFront", "CloudFront Functions", "EC2", "Bash"],
    facts: [
      { value: "3", label: "apps served from one domain" },
      { value: "1", label: "edge function for routing" },
    ],
    links: { live: "/" },
    problem:
      "Host a portfolio, two Supabase apps and a separately built SPA under one domain, cheaply, with deep links that work.",
    architecture: [
      { label: "Edge", nodes: [{ name: "CloudFront", detail: "Function maps clean URLs and SPA routes to files" }] },
      {
        label: "Static (S3)",
        nodes: [
          { name: "Next.js export", detail: "Portfolio, /apps, /htracker, /job-tracker" },
          { name: "Vite build", detail: "/squat, copied into the export" },
        ],
      },
      { label: "Dynamic", nodes: [{ name: "NestJS API", detail: "Docker on EC2" }, { name: "Supabase", detail: "Trackers' data" }] },
    ],
    decisions: [
      {
        title: "Static export + an edge function instead of a Node server",
        body: "Everything that can be static is. A CloudFront Function rewrites /squat/* to the SPA shell and clean URLs to index.html files, so there's no server to run for the frontend.",
        tradeoff: "No server-side rendering on demand; nothing here needs it.",
      },
    ],
    highlights: [
      "In development, Next proxies /squat to the Vite dev server, so the whole site runs on one port.",
      "The deploy script syncs to S3 and invalidates CloudFront; a failure updating the edge function doesn't skip the invalidation.",
    ],
    next: ["Move deploys to GitHub Actions with OIDC instead of local credentials."],
    askMeAbout: ["Routing a SPA under a sub-path on CloudFront"],
  },
];

export function caseStudyBySlug(slug: string): CaseStudy | undefined {
  return caseStudies.find((study) => study.slug === slug);
}

export const caseStudyPath = (slug: string) => `/projects/${slug}/`;
