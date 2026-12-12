-- Job tracker: add Bengaluru, two sources (Shine, Himalayas) and companies that
-- hire engineers in Bengaluru. Adds to what is there; your own edits stay.
-- Safe to run twice.

alter table public.job_profile
  alter column locations set default array['Kochi', 'Trivandrum', 'Bengaluru'],
  alter column sources set default array[
    'infopark', 'technopark', 'cutshort', 'instahyre', 'shine', 'himalayas',
    'greenhouse', 'lever', 'ashby', 'careers'
  ];

update public.job_profile
set locations = locations || array['Bengaluru']
where not exists (select 1 from unnest(locations) as place where place ~* '(bengaluru|bangalore)');

update public.job_profile
set sources = sources || array(
  select id from unnest(array['shine', 'himalayas']) as id where id <> all (sources)
);

with extra as (
  select entry, ord
  from jsonb_array_elements('[
    {"name": "Okta", "ats": "greenhouse", "slug": "okta"},
    {"name": "Zscaler", "ats": "greenhouse", "slug": "zscaler"},
    {"name": "Rubrik", "ats": "greenhouse", "slug": "rubrik"},
    {"name": "Databricks", "ats": "greenhouse", "slug": "databricks"},
    {"name": "Stripe", "ats": "greenhouse", "slug": "stripe"},
    {"name": "Fivetran", "ats": "greenhouse", "slug": "fivetran"},
    {"name": "Harness", "ats": "greenhouse", "slug": "harnessinc"},
    {"name": "Twilio", "ats": "greenhouse", "slug": "twilio"},
    {"name": "InMobi", "ats": "greenhouse", "slug": "inmobi"},
    {"name": "Glance", "ats": "greenhouse", "slug": "glance"},
    {"name": "HackerRank", "ats": "greenhouse", "slug": "hackerrank"},
    {"name": "Commvault", "ats": "greenhouse", "slug": "commvault"},
    {"name": "Groww", "ats": "greenhouse", "slug": "groww"},
    {"name": "Samsara", "ats": "greenhouse", "slug": "samsara"},
    {"name": "Toast", "ats": "greenhouse", "slug": "toast"},
    {"name": "Meesho", "ats": "lever", "slug": "meesho"},
    {"name": "Mindtickle", "ats": "lever", "slug": "mindtickle"},
    {"name": "Level AI", "ats": "lever", "slug": "levelai"},
    {"name": "FamPay", "ats": "lever", "slug": "fampay"},
    {"name": "Saviynt", "ats": "lever", "slug": "saviynt"},
    {"name": "Sarvam AI", "ats": "ashby", "slug": "sarvam"},
    {"name": "Snowflake", "ats": "ashby", "slug": "snowflake"},
    {"name": "UiPath", "ats": "ashby", "slug": "uipath"},
    {"name": "ClickHouse", "ats": "ashby", "slug": "clickhouse"}
  ]'::jsonb) with ordinality as list (entry, ord)
)
update public.job_profile as profile
set watchlist = profile.watchlist || coalesce(
  (
    select jsonb_agg(extra.entry order by extra.ord)
    from extra
    where not exists (
      select 1
      from jsonb_array_elements(profile.watchlist) as existing
      where existing ->> 'ats' = extra.entry ->> 'ats' and existing ->> 'slug' = extra.entry ->> 'slug'
    )
  ),
  '[]'::jsonb
);
