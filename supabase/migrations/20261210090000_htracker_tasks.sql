-- Habit Logs task manager: lists and tasks (with one level of subtasks), in
-- the spirit of Google Tasks. Safe to run more than once.
--
-- Apply with `npx supabase db push`, or paste into the Supabase SQL editor.
-- Needs public.htracker_is_allowed() from src/htracker/schema.sql.

create table if not exists public.task_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  list_id uuid not null references public.task_lists (id) on delete cascade,
  -- Set for a subtask. Only one level deep; the app never nests further.
  parent_id uuid references public.tasks (id) on delete cascade,
  title text not null,
  notes text not null default '',
  due date,
  starred boolean not null default false,
  completed_at timestamptz,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists task_lists_user_idx on public.task_lists (user_id, sort_order);
create index if not exists tasks_user_list_idx on public.tasks (user_id, list_id);
create index if not exists tasks_parent_idx on public.tasks (parent_id);

alter table public.task_lists enable row level security;
alter table public.tasks enable row level security;

drop policy if exists "task_lists_own_allowed" on public.task_lists;
create policy "task_lists_own_allowed"
on public.task_lists
for all
to authenticated
using (auth.uid() = user_id and public.htracker_is_allowed())
with check (auth.uid() = user_id and public.htracker_is_allowed());

drop policy if exists "tasks_own_allowed" on public.tasks;
create policy "tasks_own_allowed"
on public.tasks
for all
to authenticated
using (auth.uid() = user_id and public.htracker_is_allowed())
with check (
  auth.uid() = user_id
  and public.htracker_is_allowed()
  -- The list must be yours too, so a task cannot be filed under someone else's list.
  and exists (
    select 1 from public.task_lists l
    where l.id = list_id and l.user_id = auth.uid()
  )
);

grant select, insert, update, delete on public.task_lists to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
