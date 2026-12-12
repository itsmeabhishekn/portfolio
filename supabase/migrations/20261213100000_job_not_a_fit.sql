-- Job tracker: why a job is not a fit. Apply BEFORE deploying the site: the
-- board reads these columns. Safe to run twice.
-- The status value stays 'not_interested'; the board calls it "Not a fit".
alter table public.jobs
  -- Tags from UNFIT_REASONS in src/job-tracker/lib/types.ts. No check
  -- constraint, so a new reason needs no migration.
  add column if not exists unfit_reasons text[] not null default '{}',
  -- Your comment, or the matched wording when a crawler rule decided.
  add column if not exists unfit_comment text,
  -- True when a crawler rule (job-crawler/src/core/fit-rules.ts) decided. Kept
  -- if you move the job back, so wrong rules can be found later.
  add column if not exists unfit_auto boolean not null default false;
