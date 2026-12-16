-- Habit Logs: devices (the iPhone widget) allowed to read the daily numbers.
-- A device asks through the habit-widget function and waits here without an
-- owner until the signed-in owner approves its code. The table holds only a
-- hash of the device's secret.
-- Safe to run more than once. Paste into the Supabase SQL editor.

create table if not exists public.widget_devices (
  id uuid primary key default gen_random_uuid(),
  -- Null while it waits for approval.
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  secret_hash text not null unique,
  -- Shown on the device and on the approval screen; cleared once approved.
  code text unique,
  code_expires_at timestamptz,
  approved_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  constraint widget_devices_state_check check (
    (user_id is null and approved_at is null and code is not null and code_expires_at is not null)
    or (user_id is not null and approved_at is not null and code is null)
  )
);

create index if not exists widget_devices_user_idx on public.widget_devices (user_id);

alter table public.widget_devices enable row level security;

-- The browser may list and remove its own devices, and never reads the hash.
-- Devices are added by the function and approved by the function below.
revoke all on public.widget_devices from anon, authenticated;
grant select (id, user_id, name, approved_at, last_seen_at) on public.widget_devices to authenticated;
grant delete on public.widget_devices to authenticated;
grant select, insert, update, delete on public.widget_devices to service_role;

drop policy if exists "widget_devices_read_own" on public.widget_devices;
create policy "widget_devices_read_own"
on public.widget_devices
for select
to authenticated
using (auth.uid() = user_id and public.htracker_is_allowed());

drop policy if exists "widget_devices_remove_own" on public.widget_devices;
create policy "widget_devices_remove_own"
on public.widget_devices
for delete
to authenticated
using (auth.uid() = user_id and public.htracker_is_allowed());

-- The name of the device waiting under a code, or null.
create or replace function public.widget_device_waiting(device_code text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select name
  from public.widget_devices
  where code = device_code
    and user_id is null
    and code_expires_at > now()
    and auth.uid() is not null
    and public.htracker_is_allowed();
$$;

-- Gives the waiting device read access to the caller's numbers. False when the
-- code is wrong or expired.
create or replace function public.widget_device_approve(device_code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.htracker_is_allowed() then
    return false;
  end if;
  update public.widget_devices
  set user_id = auth.uid(), approved_at = now(), code = null, code_expires_at = null
  where code = device_code
    and user_id is null
    and code_expires_at > now();
  return found;
end;
$$;

revoke all on function public.widget_device_waiting(text) from public, anon;
revoke all on function public.widget_device_approve(text) from public, anon;
grant execute on function public.widget_device_waiting(text) to authenticated;
grant execute on function public.widget_device_approve(text) to authenticated;

notify pgrst, 'reload schema';
