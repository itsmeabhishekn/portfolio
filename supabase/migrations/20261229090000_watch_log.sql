-- Watch log (/watch/): films and series each account has seen, wants to see or
-- was asked about. Run once in the SQL editor. Safe to run more than once.
--
-- Invite someone:
--   insert into public.htracker_allowlist (email, watch) values ('name@gmail.com', true)
--   on conflict (email) do update set watch = true;
-- (An account on the allowlist can also open the habit tracker, with its own empty board.)

begin;

-- Whoever already has the job tracker (the owner) gets the watch log; nobody else does.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'htracker_allowlist' and column_name = 'watch'
  ) then
    alter table public.htracker_allowlist add column watch boolean not null default false;
    update public.htracker_allowlist set watch = true where job_tracker;
  end if;
end;
$$;

create or replace function public.watch_is_allowed()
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
      and watch
  );
$$;

revoke all on function public.watch_is_allowed() from public;
grant execute on function public.watch_is_allowed() to authenticated;

create table if not exists public.watch_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  media text not null check (media in ('movie', 'tv')),
  tmdb_id int not null,
  -- seen: watched (all or some seasons). want: on the list.
  -- unseen: asked, not seen yet, fine to recommend. skip: never recommend.
  state text not null check (state in ('seen', 'want', 'unseen', 'skip')),
  rating text check (rating in ('loved', 'liked', 'disliked')),
  -- Every time it was watched: [{"on": "2019-07-01", "about": true}], oldest first.
  viewings jsonb not null default '[]' check (jsonb_typeof(viewings) = 'array'),
  -- Series only: the last season watched.
  seasons_seen smallint check (seasons_seen >= 0),
  -- "Not now" on a rewatch: stay quiet until this day.
  snoozed_until date,
  -- Never suggest a rewatch or a new season of this again.
  muted boolean not null default false,
  -- "Watching tonight" was tapped; the next visit asks how it was.
  picked_at timestamptz,
  -- Title, poster, genres and so on from TMDB, refreshed when it gets old.
  meta jsonb not null,
  meta_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, media, tmdb_id),
  check ((state = 'seen') = (rating is not null))
);

alter table public.watch_entries enable row level security;

drop policy if exists "watch_entries_own_allowed" on public.watch_entries;
create policy "watch_entries_own_allowed"
on public.watch_entries
for all
to authenticated
using (auth.uid() = user_id and public.watch_is_allowed())
with check (auth.uid() = user_id and public.watch_is_allowed());

grant select, insert, update, delete on public.watch_entries to authenticated;

commit;

-- Check: your own account should say true.
select email, watch from public.htracker_allowlist order by email;
