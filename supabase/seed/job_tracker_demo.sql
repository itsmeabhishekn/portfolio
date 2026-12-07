-- Demo rows for the job tracker board (source = 'demo').
-- Optional. Run in the Supabase SQL editor AFTER the migration, and after you
-- have signed in to the site once with your allowlisted Google account.
--
-- Remove them later with:
--   delete from public.jobs where source = 'demo';
--   delete from public.companies where name_key like 'demo %';

do $$
declare
  owner uuid;
  c_infopark uuid;
  c_techno uuid;
  c_remote uuid;
begin
  select u.id into owner
  from auth.users u
  join public.htracker_allowlist a on lower(a.email) = lower(u.email)
  order by u.created_at
  limit 1;

  if owner is null then
    raise exception 'No allowlisted user found. Sign in once, then rerun.';
  end if;

  insert into public.job_profile (user_id) values (owner)
  on conflict (user_id) do nothing;

  insert into public.companies (user_id, name, name_key, website, careers_page, size, industry, hq_location, public_contact_email, contact_email_source, recruiter_search_urls, enriched_at)
  values
    (owner, 'Demo Backwaters Tech', 'demo backwaters tech', 'https://example.com', 'https://example.com/careers', '51-200', 'Product engineering', 'Kochi', 'careers@example.com', 'https://example.com/careers', '[]', now()),
    (owner, 'Demo Lagoon Labs', 'demo lagoon labs', 'https://example.org', null, '11-50', 'Fintech', 'Trivandrum', null, null, '[]', now()),
    (owner, 'Demo Remote Co', 'demo remote co', 'https://example.net', 'https://example.net/jobs', '201-500', 'Developer tools', 'Bengaluru', null, null, '[]', now())
  on conflict (user_id, name_key) do nothing;

  select id into c_infopark from public.companies where user_id = owner and name_key = 'demo backwaters tech';
  select id into c_techno from public.companies where user_id = owner and name_key = 'demo lagoon labs';
  select id into c_remote from public.companies where user_id = owner and name_key = 'demo remote co';

  insert into public.jobs (user_id, company_id, dedupe_key, title, location, work_mode, experience_range, exp_min, exp_max, posted_date, deadline, source, source_url, description, skills, match_score, match_reasons, status, follow_up_date)
  values
    (owner, c_infopark, 'demo backwaters tech|senior nodejs developer|kochi', 'Senior Node.js Developer', 'Infopark, Kochi', 'onsite', '3-6 years', 3, 6, current_date - 1, current_date + 5, 'demo', 'https://example.com/jobs/1', 'Build NestJS microservices with Kafka and Redis.', array['Node.js','NestJS','Kafka','Redis','PostgreSQL'], 92, '["Skills: Node.js, NestJS, Kafka, Redis, PostgreSQL (5/5) +35", "Title matches Node.js +15", "Location: Kochi +30", "Experience 3-6 yrs fits +20"]', 'new', null),
    (owner, c_techno, 'demo lagoon labs|backend engineer typescript|trivandrum', 'Backend Engineer (TypeScript)', 'Technopark, Trivandrum', 'hybrid', '2-5 years', 2, 5, current_date - 3, current_date + 12, 'demo', 'https://example.org/jobs/2', 'TypeScript, Node.js, MongoDB, Docker, AWS.', array['TypeScript','Node.js','MongoDB','Docker','AWS'], 88, '["Skills: TypeScript, Node.js, MongoDB, Docker, AWS (4.5/5) +32", "Title matches TypeScript +15", "Location: Trivandrum +30", "Experience 2-5 yrs overlaps +20"]', 'shortlisted', null),
    (owner, c_remote, 'demo remote co|full stack engineer node react|remote', 'Full Stack Engineer (Node + React)', 'Remote, India', 'remote', '4+ years', 4, null, current_date - 6, null, 'demo', 'https://example.net/jobs/3', 'Node.js, React, Next.js, PostgreSQL.', array['Node.js','React','Next.js','PostgreSQL'], 81, '["Skills: Node.js, PostgreSQL, React, Next.js (3/4) +26", "Title matches Node.js +15", "Location: Remote (India) +30", "Experience 4+ yrs overlaps +10"]', 'applied', current_date + 2),
    (owner, c_infopark, 'demo backwaters tech|java developer|kochi', 'Java Developer', 'Infopark, Kochi', 'onsite', '5-8 years', 5, 8, current_date - 2, current_date + 20, 'demo', 'https://example.com/jobs/4', 'Spring Boot services.', array['Java','Spring'], 30, '["Skills: none of yours (0/2) +0", "Location: Kochi +30"]', 'new', null),
    (owner, c_techno, 'demo lagoon labs|nestjs developer|trivandrum', 'NestJS Developer', 'Technopark, Trivandrum', 'onsite', '3-5 years', 3, 5, current_date - 14, current_date - 1, 'demo', 'https://example.org/jobs/5', 'NestJS, PostgreSQL, Redis.', array['NestJS','PostgreSQL','Redis'], 95, '["Skills: NestJS, PostgreSQL, Redis (3/3) +35", "Title matches NestJS +15", "Location: Trivandrum +30", "Experience 3-5 yrs fits +20"]', 'interview', current_date),
    (owner, c_remote, 'demo remote co|platform engineer|remote', 'Platform Engineer', 'Remote, India', 'remote', '5-9 years', 5, 9, current_date - 20, null, 'demo', 'https://example.net/jobs/6', 'Kubernetes, Go, Terraform.', array['Kubernetes','Terraform','Docker'], 44, '["Skills: Docker (1/3) +12", "Location: Remote (India) +30"]', 'rejected', null)
  on conflict (user_id, dedupe_key) do nothing;
end;
$$;
