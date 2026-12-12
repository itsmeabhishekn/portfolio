-- Job tracker: add Gurugram, Pune and Hyderabad, companies hiring there, and
-- fetch only posts from the last 6 days (was 21). Safe to run twice.

alter table public.job_profile
  alter column locations set default array['Kochi', 'Trivandrum', 'Bengaluru', 'Gurugram', 'Pune', 'Hyderabad'],
  alter column lookback_days set default 6;

-- A number you set yourself in Settings stays.
update public.job_profile set lookback_days = 6 where lookback_days = 21;

update public.job_profile
set locations = locations || array(
  select city from unnest(array['Gurugram', 'Pune', 'Hyderabad']) as city where city <> all (locations)
);

with extra as (
  select entry, ord
  from jsonb_array_elements('[
    {"name": "Druva", "ats": "greenhouse", "slug": "druva"},
    {"name": "NICE", "ats": "greenhouse", "slug": "nice"},
    {"name": "PubMatic", "ats": "greenhouse", "slug": "pubmatic"},
    {"name": "Zenoti", "ats": "greenhouse", "slug": "zenoti"},
    {"name": "HighRadius", "ats": "greenhouse", "slug": "highradius"}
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
