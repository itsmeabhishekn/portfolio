-- Job tracker: companies, jobs, status history, crawl runs and the editable
-- search profile. Safe to run more than once, but run
-- 20261217090000_htracker_more_accounts.sql again after it: this file puts back
-- an access check that lets every Habit Logs account into the job tracker.
--
-- Apply with `npx supabase db push`, or paste into the Supabase SQL editor.
-- Access reuses the htracker allowlist: a row in public.htracker_allowlist
-- with your Google email is all you need (src/htracker/schema.sql).

-- The allowlist already exists when htracker is set up. Creating it here only
-- matters on a fresh project; it never touches existing rows.
create table if not exists public.htracker_allowlist (
  email text primary key
);
alter table public.htracker_allowlist enable row level security;

create or replace function public.jt_is_allowed()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.htracker_allowlist
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.jt_is_allowed() from public;
grant execute on function public.jt_is_allowed() to authenticated;

-- ---------------------------------------------------------------------------
-- Profile: what the crawler searches for and how jobs are scored.
-- Column defaults are the starting profile; edit them in the UI (Settings).
-- ---------------------------------------------------------------------------
create table if not exists public.job_profile (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Search terms sent to job sites, and used to decide if a title is relevant.
  keywords text[] not null default array[
    'node', 'nodejs', 'nestjs', 'typescript', 'backend', 'full stack', 'mern'
  ],
  -- Skills you have now (full weight) and are learning (half weight).
  core_skills text[] not null default array[
    'Node.js', 'NestJS', 'TypeScript', 'JavaScript', 'Express', 'Kafka',
    'Redis', 'Docker', 'MongoDB', 'PostgreSQL', 'Microservices', 'REST'
  ],
  learning_skills text[] not null default array['React', 'Next.js', 'AWS'],
  locations text[] not null default array['Kochi', 'Trivandrum'],
  remote_ok boolean not null default true,
  exp_min int not null default 3,
  exp_max int not null default 6,
  excluded_companies text[] not null default '{}',
  -- Each entry: {"name", "careers_url"} for a careers page, or
  -- {"name", "ats": "greenhouse" | "lever" | "ashby", "slug"} for a job board API.
  watchlist jsonb not null default '[
    {"name": "Fingent", "careers_url": "https://www.fingent.com/careers/"},
    {"name": "Travancore Analytics", "careers_url": "https://www.travancoreanalytics.com/careers/"},
    {"name": "IBS Software", "careers_url": "https://careers.ibsplc.com/"},
    {"name": "GitLab", "ats": "greenhouse", "slug": "gitlab"},
    {"name": "MongoDB", "ats": "greenhouse", "slug": "mongodb"},
    {"name": "Elastic", "ats": "greenhouse", "slug": "elastic"},
    {"name": "Razorpay", "ats": "greenhouse", "slug": "razorpaysoftwareprivatelimited"},
    {"name": "Zeta", "ats": "lever", "slug": "zeta"},
    {"name": "CRED", "ats": "lever", "slug": "cred"},
    {"name": "Paytm", "ats": "lever", "slug": "paytm"},
    {"name": "Supabase", "ats": "ashby", "slug": "supabase"},
    {"name": "PostHog", "ats": "ashby", "slug": "posthog"},
    {"name": "Plane", "ats": "ashby", "slug": "plane"}
  ]'::jsonb,
  -- Adapters to run. Remove an id to switch a source off.
  sources text[] not null default array[
    'infopark', 'technopark', 'cutshort', 'instahyre',
    'greenhouse', 'lever', 'ashby', 'careers'
  ],
  min_score int not null default 40,
  lookback_days int not null default 21,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Companies: enriched once and cached.
-- ---------------------------------------------------------------------------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  name_key text not null,
  website text,
  careers_page text,
  linkedin_company_url text,
  size text,
  industry text,
  hq_location text,
  public_contact_email text,
  -- Page the email was published on, so you can check it.
  contact_email_source text,
  recruiter_search_urls jsonb not null default '[]'::jsonb,
  enriched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name_key)
);

-- ---------------------------------------------------------------------------
-- Crawl runs. Created by the crawler (schedule) or the trigger function
-- (manual "Run crawl now"). Only the service role writes here.
-- ---------------------------------------------------------------------------
create table if not exists public.crawl_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  trigger text not null default 'schedule'
    check (trigger in ('schedule', 'manual')),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'partial', 'failed')),
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  jobs_found int not null default 0,
  jobs_new int not null default 0,
  -- {"<source>": {"found", "kept", "new", "ms"}}
  source_stats jsonb not null default '{}'::jsonb,
  -- {"<source>": "<message>"}; a source listed here failed or was skipped.
  errors jsonb not null default '{}'::jsonb,
  run_url text
);

create index if not exists crawl_runs_user_requested_idx
  on public.crawl_runs (user_id, requested_at desc);

-- ---------------------------------------------------------------------------
-- Jobs.
-- ---------------------------------------------------------------------------
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  company_id uuid references public.companies (id) on delete set null,
  -- normalised company | title | location, built by the crawler.
  dedupe_key text not null,
  title text not null,
  location text,
  work_mode text not null default 'unknown'
    check (work_mode in ('onsite', 'hybrid', 'remote', 'unknown')),
  experience_range text,
  exp_min numeric,
  exp_max numeric,
  salary text,
  posted_date date,
  deadline date,
  source text not null,
  source_url text,
  apply_url text,
  description text,
  skills text[] not null default '{}',
  match_score int not null default 0 check (match_score between 0 and 100),
  match_reasons jsonb not null default '[]'::jsonb,
  status text not null default 'new'
    check (status in (
      'new', 'shortlisted', 'applied', 'interview', 'offer', 'rejected', 'not_interested'
    )),
  notes text,
  applied_date date,
  follow_up_date date,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  first_seen_run_id uuid references public.crawl_runs (id) on delete set null,
  last_seen_run_id uuid references public.crawl_runs (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create index if not exists jobs_user_status_idx on public.jobs (user_id, status);
create index if not exists jobs_user_first_seen_idx on public.jobs (user_id, first_seen_at desc);
create index if not exists jobs_company_idx on public.jobs (company_id);

create table if not exists public.job_status_history (
  id bigint generated always as identity primary key,
  job_id uuid not null references public.jobs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_at timestamptz not null default now()
);

create index if not exists job_status_history_job_idx
  on public.job_status_history (job_id, changed_at desc);

-- ---------------------------------------------------------------------------
-- Triggers: keep updated_at fresh, record every status change, and stamp
-- applied_date the first time a job moves to "applied".
-- ---------------------------------------------------------------------------
create or replace function public.jt_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists jobs_touch_updated_at on public.jobs;
create trigger jobs_touch_updated_at
before update on public.jobs
for each row execute function public.jt_touch_updated_at();

drop trigger if exists companies_touch_updated_at on public.companies;
create trigger companies_touch_updated_at
before update on public.companies
for each row execute function public.jt_touch_updated_at();

drop trigger if exists job_profile_touch_updated_at on public.job_profile;
create trigger job_profile_touch_updated_at
before update on public.job_profile
for each row execute function public.jt_touch_updated_at();

create or replace function public.jt_stamp_applied_date()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'applied'
     and new.applied_date is null
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.applied_date := (now() at time zone 'Asia/Kolkata')::date;
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_stamp_applied_date on public.jobs;
create trigger jobs_stamp_applied_date
before insert or update of status on public.jobs
for each row execute function public.jt_stamp_applied_date();

-- security definer: history rows are written for the user without giving
-- them insert rights on the history table.
create or replace function public.jt_record_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.job_status_history (job_id, user_id, from_status, to_status)
    values (new.id, new.user_id, null, new.status);
  elsif old.status is distinct from new.status then
    insert into public.job_status_history (job_id, user_id, from_status, to_status)
    values (new.id, new.user_id, old.status, new.status);
  end if;
  return null;
end;
$$;

revoke all on function public.jt_record_status_change() from public;

drop trigger if exists jobs_record_status_change on public.jobs;
create trigger jobs_record_status_change
after insert or update of status on public.jobs
for each row execute function public.jt_record_status_change();

-- ---------------------------------------------------------------------------
-- RLS: same shape as htracker. The crawler uses the service role key, which
-- bypasses RLS, and only ever runs server-side (GitHub Actions / Edge Function).
-- ---------------------------------------------------------------------------
alter table public.job_profile enable row level security;
alter table public.companies enable row level security;
alter table public.jobs enable row level security;
alter table public.job_status_history enable row level security;
alter table public.crawl_runs enable row level security;

drop policy if exists "job_profile_own_allowed" on public.job_profile;
create policy "job_profile_own_allowed"
on public.job_profile
for all
to authenticated
using (auth.uid() = user_id and public.jt_is_allowed())
with check (auth.uid() = user_id and public.jt_is_allowed());

drop policy if exists "companies_own_allowed" on public.companies;
create policy "companies_own_allowed"
on public.companies
for all
to authenticated
using (auth.uid() = user_id and public.jt_is_allowed())
with check (auth.uid() = user_id and public.jt_is_allowed());

drop policy if exists "jobs_own_allowed" on public.jobs;
create policy "jobs_own_allowed"
on public.jobs
for all
to authenticated
using (auth.uid() = user_id and public.jt_is_allowed())
with check (auth.uid() = user_id and public.jt_is_allowed());

-- History and crawl runs are read-only from the browser.
drop policy if exists "job_status_history_own_read" on public.job_status_history;
create policy "job_status_history_own_read"
on public.job_status_history
for select
to authenticated
using (auth.uid() = user_id and public.jt_is_allowed());

drop policy if exists "crawl_runs_own_read" on public.crawl_runs;
create policy "crawl_runs_own_read"
on public.crawl_runs
for select
to authenticated
using (auth.uid() = user_id and public.jt_is_allowed());

grant select, insert, update on public.job_profile to authenticated;
grant select, insert, update, delete on public.companies to authenticated;
grant select, insert, update, delete on public.jobs to authenticated;
grant select on public.job_status_history to authenticated;
grant select on public.crawl_runs to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: the board refreshes when the crawler inserts jobs or a run ends.
-- Realtime respects the RLS policies above.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'jobs'
    ) then
      alter publication supabase_realtime add table public.jobs;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'crawl_runs'
    ) then
      alter publication supabase_realtime add table public.crawl_runs;
    end if;
  end if;
end;
$$;
