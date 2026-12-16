-- Habit Logs: a day can now be closed without doing the habit.
--   done     the habit was done (every existing row)
--   slipped  it was not done; the streak ends
--   skipped  it could not be done that day; the streak pauses
-- Safe to run more than once. Paste into the Supabase SQL editor BEFORE
-- deploying the app version that uses it.

alter table public.checkins
  add column if not exists status text not null default 'done';

alter table public.checkins
  drop constraint if exists checkins_status_check;
alter table public.checkins
  add constraint checkins_status_check check (status in ('done', 'slipped', 'skipped'));

-- Let the API see the new column straight away.
notify pgrst, 'reload schema';
