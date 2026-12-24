-- Throttle Club accounts: one save per rider, written by the game at /throttle/.
-- settings: sound, weather, traffic, riding help and the other choices in the game's Settings.
-- progress: credits, owned bikes, the bike ridden, paint, bus-jump count.
-- records: race wins and losses, best wheelie, best stoppie, stunt park bests.
-- Graphics, frame rate and controls stay on each device and never come here.
--
-- Any Google account can sign in to the game (unlike the habit and job trackers),
-- so the only policy lets a rider read and change their own row and nothing else.

create table if not exists public.throttle_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rider_name text not null default ''
    constraint throttle_profiles_name_check check (char_length(rider_name) <= 16),
  settings jsonb not null default '{}'::jsonb,
  progress jsonb not null default '{}'::jsonb,
  records jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  -- The game sends well under 2 KB. The cap stops anyone storing junk with their own token.
  constraint throttle_profiles_shape_check check (
    jsonb_typeof(settings) = 'object'
    and jsonb_typeof(progress) = 'object'
    and jsonb_typeof(records) = 'object'
    and octet_length(settings::text) + octet_length(progress::text) + octet_length(records::text) <= 16384
  )
);

alter table public.throttle_profiles enable row level security;

drop policy if exists "throttle_profiles_own" on public.throttle_profiles;
create policy "throttle_profiles_own"
on public.throttle_profiles
for all
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

revoke all on public.throttle_profiles from anon;
grant select, insert, update, delete on public.throttle_profiles to authenticated;
