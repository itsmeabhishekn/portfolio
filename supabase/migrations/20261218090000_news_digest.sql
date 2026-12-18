-- Tech news digest for the public /news/ page. Anyone can read it; only the
-- news-digest GitHub Action (service role) writes, through news_save_digest.
--
-- Uses the GitHub token the job crawl already stored in the vault
-- ('github_dispatch_token': this repository only, Actions read and write).
-- Safe to run more than once.

begin;

create table if not exists public.news_digests (
  day date primary key,
  tldr text not null,
  -- Model that wrote the summaries; null when the digest was built without AI.
  ai_model text,
  item_count integer not null default 0,
  -- Per-source counts and errors from the run, for debugging.
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.news_items (
  id bigint generated always as identity primary key,
  day date not null references public.news_digests (day) on delete cascade,
  rank smallint not null,
  title text not null,
  url text not null,
  source text not null,
  published_at timestamptz,
  excerpt text not null default '',
  summary text not null default '',
  why_it_matters text not null default '',
  interview_angle text not null default '',
  tag text not null check (tag in ('Release', 'AI', 'Security', 'Career', 'Industry', 'Engineering')),
  -- [{ "term": "...", "explanation": "..." }]
  terms jsonb not null default '[]'::jsonb,
  score real not null default 0,
  points integer,
  comments integer,
  comments_url text,
  unique (day, rank)
);

create index if not exists news_items_day_idx on public.news_items (day desc, rank);

alter table public.news_digests enable row level security;
alter table public.news_items enable row level security;

-- Public read. There are no insert, update or delete policies, so only the
-- service role can write.
drop policy if exists "news_digests_public_read" on public.news_digests;
create policy "news_digests_public_read" on public.news_digests for select to anon, authenticated using (true);

drop policy if exists "news_items_public_read" on public.news_items;
create policy "news_items_public_read" on public.news_items for select to anon, authenticated using (true);

-- Replaces one day's digest in a single transaction, so readers never see a
-- day with half its stories.
create or replace function public.news_save_digest(
  p_day date,
  p_tldr text,
  p_ai_model text,
  p_sources jsonb,
  p_items jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved integer;
begin
  insert into public.news_digests (day, tldr, ai_model, sources, item_count, updated_at)
  values (p_day, p_tldr, p_ai_model, coalesce(p_sources, '[]'::jsonb), jsonb_array_length(p_items), now())
  on conflict (day) do update
    set tldr = excluded.tldr,
        ai_model = excluded.ai_model,
        sources = excluded.sources,
        item_count = excluded.item_count,
        updated_at = now();

  delete from public.news_items where day = p_day;

  insert into public.news_items (
    day, rank, title, url, source, published_at, excerpt, summary, why_it_matters,
    interview_angle, tag, terms, score, points, comments, comments_url
  )
  select
    p_day,
    (item ->> 'rank')::smallint,
    item ->> 'title',
    item ->> 'url',
    item ->> 'source',
    (item ->> 'published_at')::timestamptz,
    coalesce(item ->> 'excerpt', ''),
    coalesce(item ->> 'summary', ''),
    coalesce(item ->> 'why_it_matters', ''),
    coalesce(item ->> 'interview_angle', ''),
    item ->> 'tag',
    coalesce(item -> 'terms', '[]'::jsonb),
    coalesce((item ->> 'score')::real, 0),
    (item ->> 'points')::integer,
    (item ->> 'comments')::integer,
    item ->> 'comments_url'
  from jsonb_array_elements(p_items) as item;

  get diagnostics saved = row_count;
  return saved;
end;
$$;

revoke all on function public.news_save_digest(date, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.news_save_digest(date, text, text, jsonb, jsonb) to service_role;

commit;

-- Schedule: Supabase starts the workflow, because GitHub's own schedule can run
-- hours late (see 20261213110000_job_crawl_schedule.sql).
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Not callable from the browser: only the cron jobs below use it.
create or replace function public.news_dispatch_digest(inputs jsonb default '{}'::jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_dispatch_token';
  if token is null then
    raise exception 'Store the GitHub token first: vault.create_secret(..., ''github_dispatch_token'')';
  end if;
  return net.http_post(
    url := 'https://api.github.com/repos/itsmeabhishekn/portfolio/actions/workflows/news-digest.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'Content-Type', 'application/json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'news-digest-cron'
    ),
    body := jsonb_build_object('ref', 'main', 'inputs', inputs),
    timeout_milliseconds := 15000
  );
end;
$$;

revoke all on function public.news_dispatch_digest(jsonb) from public, anon, authenticated;

-- pg_cron runs in UTC. 01:30 UTC = 07:00 IST; 04:00 UTC = 09:30 IST, which does
-- nothing if today's digest is already saved.
select cron.schedule('news-digest-morning', '30 1 * * *', $$select public.news_dispatch_digest()$$);
select cron.schedule(
  'news-digest-backup',
  '0 4 * * *',
  $$select public.news_dispatch_digest('{"skip_if_exists": "1"}'::jsonb)$$
);

-- To check it: run  select public.news_dispatch_digest();  then, a few seconds later,
--   select status_code, content, error_msg from net._http_response order by created desc limit 1;
-- 204 (or 200) means GitHub accepted it. The digest shows on /news/ about a minute later.
