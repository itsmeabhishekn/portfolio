-- Job tracker: application emails, reviewed on the board and sent through Gmail
-- by the send-applications Edge Function. Apply BEFORE deploying the site.
-- Nothing is sent until job_profile.email_sending is switched on in the
-- "Ready to send" tab. Safe to run twice.

create extension if not exists pg_cron;
create extension if not exists pg_net;

alter table public.job_profile
  add column if not exists email_sending boolean not null default false;

create table if not exists public.application_emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Kept when the job is deleted: "one email per address per week" needs it.
  job_id uuid unique references public.jobs (id) on delete set null,
  to_email text not null check (to_email ~* '^[a-z0-9._%+-]+@([a-z0-9-]+\.)+[a-z]{2,}$'),
  -- Page the address was published on; null if you typed it in.
  email_source text,
  subject text not null check (subject <> '' and subject !~ '[\r\n]'),
  body text not null check (body <> ''),
  resume text not null check (resume in ('backend', 'full_stack')),
  -- draft: edited, not approved. skipped: you said no. queued: approved.
  status text not null default 'draft'
    check (status in ('draft', 'skipped', 'queued', 'sending', 'sent', 'failed')),
  queued_at timestamptz,
  sending_at timestamptz,
  sent_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists application_emails_user_status_idx
  on public.application_emails (user_id, status);

drop trigger if exists application_emails_touch_updated_at on public.application_emails;
create trigger application_emails_touch_updated_at
before update on public.application_emails
for each row execute function public.jt_touch_updated_at();

-- The job moves to Applied in the same transaction that records the email.
create or replace function public.jt_mark_emailed_job_applied()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.jobs
  set status = 'applied'
  where id = new.job_id and user_id = new.user_id and status in ('new', 'shortlisted');
  return null;
end;
$$;

revoke all on function public.jt_mark_emailed_job_applied() from public, anon, authenticated;

drop trigger if exists application_emails_mark_applied on public.application_emails;
create trigger application_emails_mark_applied
after update of status on public.application_emails
for each row
when (new.status = 'sent' and old.status is distinct from 'sent')
execute function public.jt_mark_emailed_job_applied();

-- The browser writes drafts and the queue. Only the function (service role)
-- records sending, sent and failed.
alter table public.application_emails enable row level security;

drop policy if exists "application_emails_own_read" on public.application_emails;
create policy "application_emails_own_read"
on public.application_emails for select to authenticated
using (auth.uid() = user_id and public.jt_is_allowed());

drop policy if exists "application_emails_own_insert" on public.application_emails;
create policy "application_emails_own_insert"
on public.application_emails for insert to authenticated
with check (auth.uid() = user_id and public.jt_is_allowed() and status in ('draft', 'skipped', 'queued'));

drop policy if exists "application_emails_own_update" on public.application_emails;
create policy "application_emails_own_update"
on public.application_emails for update to authenticated
using (auth.uid() = user_id and public.jt_is_allowed() and status not in ('sending', 'sent'))
with check (auth.uid() = user_id and public.jt_is_allowed() and status in ('draft', 'skipped', 'queued'));

revoke all on public.application_emails from anon, authenticated;
grant select, insert, update on public.application_emails to authenticated;
grant all on public.application_emails to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'application_emails'
     ) then
    alter publication supabase_realtime add table public.application_emails;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The timer. A random secret in Vault proves a call comes from this cron job.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'application_email_cron_secret') then
    perform vault.create_secret(
      gen_random_uuid()::text || gen_random_uuid()::text, 'application_email_cron_secret');
  end if;
end;
$$;

create or replace function public.jt_is_email_cron(secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'application_email_cron_secret' and decrypted_secret = secret
  );
$$;

revoke all on function public.jt_is_email_cron(text) from public, anon, authenticated;
grant execute on function public.jt_is_email_cron(text) to service_role;

-- Calls the function only when there is something to do. The function decides
-- whether an email is due (supabase/functions/send-applications/rules.ts).
create or replace function public.jt_send_due_email()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.application_emails e
    join public.job_profile p on p.user_id = e.user_id
    where e.status = 'sending' or (e.status = 'queued' and p.email_sending)
  ) then
    return null;
  end if;
  return net.http_post(
    url := 'https://edgjmuuiivyqcrtajvtf.supabase.co/functions/v1/send-applications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'application_email_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke all on function public.jt_send_due_email() from public, anon, authenticated;

-- pg_cron runs in UTC: 04:00 to 12:59 covers 09:30 to 18:00 IST, Monday to Friday.
select cron.schedule('send-application-emails', '*/2 4-12 * * 1-5', $$select public.jt_send_due_email()$$);

-- ---------------------------------------------------------------------------
-- Look again at companies where DuckDuckGo's bot check hid the website.
-- ---------------------------------------------------------------------------
update public.companies
set enriched_at = null
where website is null and public_contact_email is null and enriched_at is not null;
