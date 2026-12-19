-- Job tracker: seek-alerts, Seek's job alert emails read from your Gmail
-- (Seek itself does not allow automated access). Needs the GitHub secrets
-- SEEK_GMAIL_CLIENT_ID, SEEK_GMAIL_CLIENT_SECRET and SEEK_GMAIL_REFRESH_TOKEN;
-- without them the crawler skips it and says so. Safe to run twice.

alter table public.job_profile
  alter column sources set default array[
    'infopark', 'technopark', 'cutshort', 'instahyre', 'shine', 'himalayas', 'seek-alerts',
    'greenhouse', 'lever', 'ashby', 'careers'
  ];

update public.job_profile
set sources = array_append(sources, 'seek-alerts')
where not ('seek-alerts' = any (sources));

-- Check: should include seek-alerts.
select sources from public.job_profile;
