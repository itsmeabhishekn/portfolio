-- Job tracker: your pay, in LPA, for application emails to posts that ask for
-- it. Private: job_profile is readable only by you. Apply BEFORE deploying the
-- site: Settings saves these columns. Safe to run twice.
alter table public.job_profile
  add column if not exists previous_ctc numeric(6, 2) check (previous_ctc > 0),
  add column if not exists expected_ctc_min numeric(6, 2) check (expected_ctc_min > 0),
  add column if not exists expected_ctc_max numeric(6, 2) check (expected_ctc_max > 0);
