-- Job tracker: start the morning crawl from Supabase. GitHub's own schedule has
-- started 11 to 15 hours late; a workflow_dispatch request is not queued that way.
--
-- BEFORE running this, store the GitHub token (the same fine-grained token as
-- GITHUB_DISPATCH_TOKEN: this repository only, Actions read and write). Run this
-- once in the SQL editor and never commit it:
--
--   select vault.create_secret('<token>', 'github_dispatch_token');
--
-- Safe to run twice: cron.schedule replaces a job that has the same name.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Not callable from the browser: only the cron jobs below use it.
create or replace function public.jt_dispatch_crawl(inputs jsonb default '{}'::jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_dispatch_token';
  if token is null then
    raise exception 'Store the GitHub token first: vault.create_secret(..., ''github_dispatch_token'')';
  end if;
  return net.http_post(
    url := 'https://api.github.com/repos/itsmeabhishekn/portfolio/actions/workflows/job-crawl.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'Content-Type', 'application/json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'job-tracker-cron'
    ),
    body := jsonb_build_object('ref', 'main', 'inputs', inputs),
    timeout_milliseconds := 15000
  );
end;
$$;

revoke all on function public.jt_dispatch_crawl(jsonb) from public, anon, authenticated;

-- pg_cron runs in UTC. 21:30 UTC = 03:00 IST; 00:00 UTC = 05:30 IST.
select cron.schedule('job-crawl-morning', '30 21 * * *', $$select public.jt_dispatch_crawl()$$);
select cron.schedule(
  'job-crawl-backup',
  '0 0 * * *',
  $$select public.jt_dispatch_crawl('{"skip_if_crawled_within_hours": "6"}'::jsonb)$$
);

-- To check it: run  select public.jt_dispatch_crawl();  then, a few seconds later,
--   select status_code, content, error_msg from net._http_response order by created desc limit 1;
-- 204 (or 200) means GitHub accepted it.
