-- Throttle Club record board: everyone's best lap of Apex Park, one per rider and bike.
-- The game (throttle/src/14s-board.js) only talks to the three functions below:
--   throttle_track_board: the ten quickest, and where the rider stands
--   throttle_track_ghost: a whole lap to race against (the record, or the rider's own)
--   throttle_submit_lap:  hand in a lap; only a rider's quickest is kept
-- All three are for signed-in riders only. Nobody can read or write the table directly.
--
-- A lap belongs to the rider's save (throttle_profiles), so "Delete my saved data" in the game
-- and deleting the account both take the laps off the board.

create table if not exists public.throttle_laps (
  track text not null constraint throttle_laps_track_check check (track in ('apex-1')),
  bike text not null constraint throttle_laps_bike_check check (bike in ('zx10r', 'd675')),
  user_id uuid not null references public.throttle_profiles (user_id) on delete cascade,
  ms integer not null constraint throttle_laps_ms_check check (ms between 80000 and 3600000),
  -- four whole numbers every 0.2 s: distance (dm), offset (cm), lean and nose (1/100 rad)
  ghost jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (track, bike, user_id)
);

create index if not exists throttle_laps_board_idx
  on public.throttle_laps (track, bike, ms, updated_at);
create index if not exists throttle_laps_user_idx
  on public.throttle_laps (user_id);

-- No policies on purpose: the functions are the only way in.
alter table public.throttle_laps enable row level security;
revoke all on public.throttle_laps from public, anon, authenticated;

create or replace function public.throttle_track_board(p_track text, p_bike text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with ranked as (
    select
      l.user_id,
      l.ms,
      row_number() over (order by l.ms, l.updated_at, l.user_id) as rank,
      coalesce(nullif(btrim(p.rider_name), ''), 'Rider') as name
    from public.throttle_laps l
    join public.throttle_profiles p on p.user_id = l.user_id
    where l.track = p_track and l.bike = p_bike
  )
  select jsonb_build_object(
    'top', coalesce(
      (select jsonb_agg(jsonb_build_object(
          'rank', r.rank, 'name', r.name, 'ms', r.ms, 'mine', r.user_id = (select auth.uid())
        ) order by r.rank)
       from ranked r where r.rank <= 10),
      '[]'::jsonb),
    'mine', (
      select jsonb_build_object('rank', r.rank, 'name', r.name, 'ms', r.ms, 'mine', true)
      from ranked r where r.user_id = (select auth.uid())),
    'total', (select count(*) from ranked)
  );
$$;

create or replace function public.throttle_track_ghost(p_track text, p_bike text, p_mine boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', coalesce(nullif(btrim(p.rider_name), ''), 'Rider'),
    'ms', l.ms,
    'ghost', l.ghost)
  from public.throttle_laps l
  join public.throttle_profiles p on p.user_id = l.user_id
  where l.track = p_track
    and l.bike = p_bike
    and (not coalesce(p_mine, false) or l.user_id = (select auth.uid()))
  order by l.ms, l.updated_at, l.user_id
  limit 1;
$$;

-- The checks catch broken and made-up laps, not a determined cheat: the lap is still timed in the browser.
create or replace function public.throttle_submit_lap(p_track text, p_bike text, p_ms integer, p_ghost jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_len integer;
  v_best integer;
  v_rank integer;
  v_refused constant jsonb := jsonb_build_object('ok', false);
begin
  if v_user is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;

  if p_track is distinct from 'apex-1'
    or p_bike is null or p_bike not in ('zx10r', 'd675')
    or p_ms is null or p_ms not between 80000 and 3600000
    or p_ghost is null or jsonb_typeof(p_ghost) <> 'array' then
    return v_refused;
  end if;

  -- one sample every 200 ms, four numbers each
  v_len := jsonb_array_length(p_ghost);
  if v_len % 4 <> 0 or v_len >= 72008 or abs(v_len / 4 - p_ms / 200) > 10 then
    return v_refused;
  end if;

  if exists (select 1 from jsonb_array_elements(p_ghost) as e(v) where jsonb_typeof(e.v) <> 'number') then
    return v_refused;
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(p_ghost) as e(v)
    where abs(e.v::numeric) >= 200000 or e.v::numeric <> trunc(e.v::numeric)
  ) then
    return v_refused;
  end if;

  -- from the line, never backwards, all the way round (the track is about 6.6 km)
  if (p_ghost ->> 0)::numeric not between 0 and 3000
    or (p_ghost ->> (v_len - 4))::numeric not between 60000 and 72000 then
    return v_refused;
  end if;
  if exists (
    select 1
    from (
      select e.v::numeric as s, lag(e.v::numeric) over (order by e.n) as before
      from jsonb_array_elements_text(p_ghost) with ordinality as e(v, n)
      where (e.n - 1) % 4 = 0
    ) d
    where d.s < d.before
  ) then
    return v_refused;
  end if;

  -- the save comes first: the game makes it at sign-in
  if not exists (select 1 from public.throttle_profiles p where p.user_id = v_user) then
    return v_refused;
  end if;

  insert into public.throttle_laps as l (track, bike, user_id, ms, ghost)
  values (p_track, p_bike, v_user, p_ms, p_ghost)
  on conflict (track, bike, user_id) do update
    set ms = excluded.ms, ghost = excluded.ghost, updated_at = now()
    where excluded.ms < l.ms;

  select l.ms into v_best
  from public.throttle_laps l
  where l.track = p_track and l.bike = p_bike and l.user_id = v_user;

  select count(*) + 1 into v_rank
  from public.throttle_laps l
  where l.track = p_track and l.bike = p_bike and l.ms < v_best;

  return jsonb_build_object('ok', true, 'rank', v_rank);
end;
$$;

revoke all on function public.throttle_track_board(text, text) from public, anon;
revoke all on function public.throttle_track_ghost(text, text, boolean) from public, anon;
revoke all on function public.throttle_submit_lap(text, text, integer, jsonb) from public, anon;
grant execute on function public.throttle_track_board(text, text) to authenticated;
grant execute on function public.throttle_track_ghost(text, text, boolean) to authenticated;
grant execute on function public.throttle_submit_lap(text, text, integer, jsonb) to authenticated;

-- lets the site see the new functions straight away
notify pgrst, 'reload schema';
