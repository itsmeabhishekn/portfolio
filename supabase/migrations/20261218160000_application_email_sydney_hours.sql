-- Application emails: jobs in Australia go out in Sydney's office hours, the
-- rest in India's. Weekdays, 09:30 to 18:00 local time; the Edge Function
-- (send-applications/rules.ts) decides per email. Safe to run twice.
--
-- Sydney's day is 04:00 to 12:30 in India in summer (AEDT) and 05:00 to 13:30
-- in winter (AEST), and Monday there starts on Sunday evening UTC. So the
-- timer now runs every 2 minutes, every day, and this function calls the Edge
-- Function only while one of the two offices is open.

create or replace function public.jt_email_office_open()
returns boolean
language sql
stable
set search_path = ''
as $$
  select bool_or(
    extract(isodow from local) between 1 and 5
    and local::time >= time '09:30'
    and local::time < time '18:00'
  )
  from (
    select now() at time zone zone as local
    from unnest(array['Asia/Kolkata', 'Australia/Sydney']) as zone
  ) as clocks;
$$;

revoke all on function public.jt_email_office_open() from public, anon, authenticated;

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
  -- A stuck 'sending' row is cleared by the next call in office hours.
  if not public.jt_email_office_open() then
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

-- Same name: replaces the India-only schedule ('*/2 4-12 * * 1-5').
select cron.schedule('send-application-emails', '*/2 * * * *', $$select public.jt_send_due_email()$$);

-- Check: the schedule should be */2 * * * *, and office_open true on weekdays
-- 04:00 to 18:00 India time (05:00 in Sydney's winter).
select schedule, active, public.jt_email_office_open() as office_open
from cron.job where jobname = 'send-application-emails';
