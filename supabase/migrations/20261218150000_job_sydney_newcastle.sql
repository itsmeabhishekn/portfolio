-- Job tracker: Sydney, Newcastle (NSW) and the Central Coast, where you have
-- full Australian work rights, plus Sydney companies' job boards. Listing a
-- place in Australia also takes remote roles open to Australia. Safe to run twice.

alter table public.job_profile
  alter column locations set default array[
    'Kochi', 'Trivandrum', 'Bengaluru', 'Gurugram', 'Pune', 'Hyderabad', 'Sydney', 'Newcastle NSW', 'Central Coast'
  ];

update public.job_profile
set locations = locations || array(
  select place from unnest(array['Sydney', 'Newcastle NSW', 'Central Coast']) as place where place <> all (locations)
);

with extra as (
  select entry, ord
  from jsonb_array_elements('[
    {"name": "Airwallex", "ats": "ashby", "slug": "airwallex"},
    {"name": "Xero", "ats": "ashby", "slug": "xero"},
    {"name": "Neara", "ats": "ashby", "slug": "neara"},
    {"name": "Relevance AI", "ats": "ashby", "slug": "relevanceai"},
    {"name": "SiteMinder", "ats": "ashby", "slug": "siteminder"},
    {"name": "Zip", "ats": "ashby", "slug": "zip"},
    {"name": "Airtasker", "ats": "ashby", "slug": "airtasker"},
    {"name": "Megaport", "ats": "lever", "slug": "megaport"},
    {"name": "Blinq", "ats": "lever", "slug": "blinq"},
    {"name": "Mable", "ats": "lever", "slug": "mable"},
    {"name": "Deputy", "ats": "lever", "slug": "deputy"},
    {"name": "Eucalyptus", "ats": "greenhouse", "slug": "eucalyptus"},
    {"name": "Prospa", "ats": "greenhouse", "slug": "prospa"}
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

-- Check: should end with Sydney, Newcastle NSW, Central Coast.
select locations, jsonb_array_length(watchlist) as watchlist_entries from public.job_profile;
