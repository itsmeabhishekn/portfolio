-- Habit Logs: more than one account. Everyone on the allowlist gets their own
-- private board. The job tracker, which shares the allowlist and can start
-- crawls and send email, stays with the accounts marked job_tracker.
-- Safe to run more than once.
--
-- Add someone:     insert into public.htracker_allowlist (email) values ('name@gmail.com');
-- Take them off:   delete from public.htracker_allowlist where email = 'name@gmail.com';
--                  (their habits are kept, but they can no longer open them)

begin;

-- Accounts on the list before this change keep the job tracker; later ones do not get it.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'htracker_allowlist' and column_name = 'job_tracker'
  ) then
    alter table public.htracker_allowlist add column job_tracker boolean not null default false;
    update public.htracker_allowlist set job_tracker = true;
  end if;
end;
$$;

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
      and job_tracker
  );
$$;

-- A check-in must also be for one of your own habits.
drop policy if exists "checkins_own_allowed" on public.checkins;
create policy "checkins_own_allowed"
on public.checkins
for all
to authenticated
using (auth.uid() = user_id and public.htracker_is_allowed())
with check (
  auth.uid() = user_id
  and public.htracker_is_allowed()
  and exists (
    select 1 from public.habits h
    where h.id = habit_id and h.user_id = auth.uid()
  )
);

commit;

-- Check: your own account should say true.
select email, job_tracker from public.htracker_allowlist order by email;
