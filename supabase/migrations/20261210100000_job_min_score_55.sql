-- Job tracker: hide matches under 55 (was 40). Safe to run more than once.
-- Only profiles still on the old default move; a value you set yourself stays.
alter table public.job_profile alter column min_score set default 55;

update public.job_profile
set min_score = 55
where min_score = 40;
