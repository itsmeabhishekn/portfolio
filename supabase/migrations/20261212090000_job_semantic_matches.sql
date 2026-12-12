-- Job tracker: how each post's requirements line up with my own work, from
-- embeddings computed in the crawler. Shown in the job drawer; match_score does
-- not use it. Safe to run more than once.
create table if not exists public.job_semantic_matches (
  job_id uuid primary key references public.jobs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  rule_score int not null,
  similarity real not null,
  -- [{ asks, source, evidence, similarity }]
  matches jsonb not null default '[]'::jsonb,
  model text not null,
  updated_at timestamptz not null default now()
);

alter table public.job_semantic_matches enable row level security;

-- Only the crawler (service role) writes.
drop policy if exists "job_semantic_matches_own_read" on public.job_semantic_matches;
create policy "job_semantic_matches_own_read"
on public.job_semantic_matches
for select
to authenticated
using (auth.uid() = user_id and public.jt_is_allowed());

grant select on public.job_semantic_matches to authenticated;
grant select, insert, update, delete on public.job_semantic_matches to service_role;
