-- Habit Logs: per-habit settings. Existing habits stay "every day, any time".
--   days      ISO weekdays it is due on (1 = Monday ... 7 = Sunday), or null
--   per_week  times a week on any days (1 to 6), or null
--             (both null means every day; never both set)
--   slot      when in the day it belongs
--   smallest  the version that still counts on a bad day, or ''
-- Safe to run more than once. Paste into the Supabase SQL editor.

alter table public.habits
  add column if not exists days smallint[],
  add column if not exists per_week smallint,
  add column if not exists slot text not null default 'any',
  add column if not exists smallest text not null default '';

alter table public.habits drop constraint if exists habits_schedule_check;
alter table public.habits add constraint habits_schedule_check check (
  (days is null or per_week is null)
  and (days is null or (cardinality(days) between 1 and 6 and days <@ array[1,2,3,4,5,6,7]::smallint[]))
  and (per_week is null or per_week between 1 and 6)
);

alter table public.habits drop constraint if exists habits_slot_check;
alter table public.habits add constraint habits_slot_check
  check (slot in ('waking', 'day', 'bed', 'any'));

-- Let the API see the new columns straight away.
notify pgrst, 'reload schema';
