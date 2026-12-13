import { addDays } from "@htracker/lib/dates";
import { DEMO_WORK_MATCHES } from "@job-tracker/lib/demo-work-matches";
import type { Company, CrawlRun, Job, JobDetails, JobStatus, Profile, UnfitReason } from "@job-tracker/lib/types";

/**
 * Sample board for /job-tracker/?demo=1. Companies are fictional and every link
 * points at an example.* domain, so nothing here describes a real employer.
 * Dates are relative to `today`, so the summary tiles always have something in them.
 */

const company = (
  id: string,
  name: string,
  domain: string,
  size: string,
  industry: string,
  hq: string,
  email: string | null,
): Company => ({
  id,
  name,
  website: `https://${domain}`,
  careers_page: `https://${domain}/careers`,
  linkedin_company_url: null,
  size,
  industry,
  hq_location: hq,
  public_contact_email: email,
  contact_email_source: email ? `https://${domain}/careers` : null,
  recruiter_search_urls: [
    { label: "LinkedIn: recruiters", url: "https://www.linkedin.com/search/results/people/" },
  ],
  enriched_at: "2026-11-01T06:00:00.000Z",
});

const COMPANIES = {
  backwaters: company("c-1", "Backwaters Tech", "backwaters.example.com", "51-200", "Product engineering", "Kochi", "careers@backwaters.example.com"),
  lagoon: company("c-2", "Lagoon Labs", "lagoon.example.org", "11-50", "Fintech", "Trivandrum", null),
  monsoon: company("c-3", "Monsoon Cloud", "monsoon.example.net", "201-500", "Developer tools", "Bengaluru", null),
  spice: company("c-4", "Spice Route Logistics", "spiceroute.example.com", "501-1000", "Logistics", "Kochi", "hr@spiceroute.example.com"),
  coir: company("c-5", "Coir Systems", "coir.example.org", "51-200", "Healthtech", "Trivandrum", null),
  harbor: company("c-6", "Harbor Payments", "harbor.example.net", "201-500", "Payments", "Remote", null),
  teak: company("c-7", "Teakwood Analytics", "teakwood.example.com", "11-50", "Data platform", "Kochi", null),
} satisfies Record<string, Company>;

type Row = {
  key: keyof typeof COMPANIES;
  title: string;
  location: string;
  mode: Job["work_mode"];
  exp: string;
  salary?: string;
  source: string;
  score: number;
  reasons: string[];
  skills: string[];
  status: JobStatus;
  /** Days ago the crawler first saw it (0 = today's run). */
  seen: number;
  posted: number;
  deadlineIn?: number;
  appliedAgo?: number;
  followUpIn?: number;
  notes?: string;
  unfit?: { reasons: UnfitReason[]; comment: string; auto?: boolean };
  description: string;
};

const ROWS: Row[] = [
  {
    key: "backwaters", title: "Senior Node.js Developer", location: "Infopark, Kochi", mode: "onsite", exp: "3-6 years",
    source: "infopark", score: 94, status: "new", seen: 0, posted: 1, deadlineIn: 5,
    skills: ["Node.js", "NestJS", "Kafka", "Redis", "PostgreSQL"],
    reasons: ["Skills: Node.js, NestJS, Kafka, Redis, PostgreSQL (5/5) +35", "Title matches Node.js +15", "Location: Kochi +30", "Experience 3-6 yrs fits +14"],
    description: "Own NestJS microservices that move order events through Kafka. Redis for hot paths, PostgreSQL as the system of record. You'll set up tracing and help the team move from cron jobs to event-driven workflows.\n\nWhat we look for:\n• 3+ years building backend services with Node.js and NestJS\n• Event-driven architecture with Kafka: retries, backpressure and failure handling\n• Redis caching and query optimisation on busy endpoints\n• Docker and automated deployments\n\nSend your CV to hiring@backwaters.example.com or call 0484 000 0000.",
  },
  {
    key: "monsoon", title: "Backend Engineer, Platform", location: "Remote, India", mode: "remote", exp: "3-5 years", salary: "₹18-26 LPA",
    source: "ashby", score: 89, status: "new", seen: 0, posted: 2,
    skills: ["TypeScript", "Node.js", "PostgreSQL", "Docker", "AWS"],
    reasons: ["Skills: TypeScript, Node.js, PostgreSQL, Docker (4/5) +30", "AWS is on your learning list +3", "Title matches backend +15", "Remote (India) +30", "Experience 3-5 yrs fits +11"],
    description: "Build the internal platform APIs other teams deploy on: job queues, rate limiting and per-tenant quotas. TypeScript end to end, PostgreSQL, containers on AWS.\n\nWhat we look for:\n• Design REST APIs with clear module boundaries in TypeScript\n• Rate limiting and caching for high-traffic APIs\n• Package and ship services with Docker\n• PostgreSQL schema design, constraints and migrations",
  },
  {
    key: "lagoon", title: "Backend Engineer (TypeScript)", location: "Technopark, Trivandrum", mode: "hybrid", exp: "2-5 years",
    source: "technopark", score: 86, status: "shortlisted", seen: 2, posted: 3, deadlineIn: 4,
    skills: ["TypeScript", "Node.js", "MongoDB", "Docker", "AWS"],
    reasons: ["Skills: TypeScript, Node.js, MongoDB, Docker (4/5) +30", "Title matches TypeScript +15", "Location: Trivandrum +30", "Experience 2-5 yrs overlaps +11"],
    notes: "Referral possible through an ex-colleague. Ask about on-call.",
    description: "Payments reconciliation service: ingest bank files, match transactions, raise exceptions. Idempotency and audit trails matter more than raw throughput here.\n\nWhat we look for:\n• Experience with payment gateways and third-party integrations\n• MongoDB in production, including replication and read performance\n• Authentication and authorisation with JWT\n• Scheduled jobs and notifications",
  },
  {
    key: "harbor", title: "Software Engineer II, Payments API", location: "Remote, India", mode: "remote", exp: "3-6 years", salary: "₹22-30 LPA",
    source: "greenhouse", score: 84, status: "shortlisted", seen: 3, posted: 5, deadlineIn: 6,
    skills: ["Node.js", "PostgreSQL", "Redis", "Kafka", "REST"],
    reasons: ["Skills: Node.js, PostgreSQL, Redis, Kafka, REST (5/5) +35", "Title matches API +10", "Remote (India) +30", "Experience 3-6 yrs fits +9"],
    description: "Public payments API used by thousands of merchants. Webhooks with retries, idempotency keys, versioned endpoints and a strict p99 budget.\n\nWhat we look for:\n• Integrated Stripe or a similar payment provider\n• Reduced API latency with Redis or similar caching\n• Asynchronous processing with Kafka or another message queue\n• Enforced data integrity in PostgreSQL with constraints and transactions",
  },
  {
    key: "spice", title: "NestJS Developer", location: "Kakkanad, Kochi", mode: "onsite", exp: "3-5 years",
    source: "cutshort", score: 92, status: "interview", seen: 12, posted: 14, appliedAgo: 9, followUpIn: 0,
    skills: ["NestJS", "PostgreSQL", "Redis", "Docker"],
    reasons: ["Skills: NestJS, PostgreSQL, Redis, Docker (4/4) +35", "Title matches NestJS +15", "Location: Kochi +30", "Experience 3-5 yrs fits +12"],
    notes: "Round 2 (system design) on Thursday. Revise outbox pattern + idempotent consumers.",
    description: "Fleet and delivery tracking backend. Driver apps push location updates; you'll design the ingestion path and the dispatch rules engine.\n\nWhat we look for:\n• Hands-on NestJS: modules, guards, validation\n• Kafka or similar for high-throughput data streams\n• PostgreSQL and Redis in production\n• Experience with logistics or delivery systems is a plus",
  },
  {
    key: "coir", title: "Backend Developer, Node.js", location: "Technopark, Trivandrum", mode: "onsite", exp: "2-4 years",
    source: "technopark", score: 78, status: "applied", seen: 4, posted: 6, appliedAgo: 0, followUpIn: 5,
    skills: ["Node.js", "Express", "MongoDB", "Redis"],
    reasons: ["Skills: Node.js, Express, MongoDB, Redis (4/4) +35", "Title matches Node.js +15", "Location: Trivandrum +30", "Experience 2-4 yrs overlaps -2"],
    description: "Patient scheduling and notifications for a network of clinics. Express services, MongoDB, Redis-backed queues for reminders.",
  },
  {
    key: "teak", title: "Data Platform Engineer (Node + Kafka)", location: "Infopark, Kochi", mode: "hybrid", exp: "4-7 years",
    source: "careers", score: 80, status: "applied", seen: 8, posted: 9, appliedAgo: 6, followUpIn: -1,
    skills: ["Kafka", "Node.js", "PostgreSQL", "Docker"],
    reasons: ["Skills: Kafka, Node.js, PostgreSQL, Docker (4/4) +35", "Location: Kochi +30", "Experience 4-7 yrs overlaps +15"],
    notes: "Follow-up overdue. Send a short note with the job crawler case study.",
    description: "Streaming pipeline from product events to the warehouse. Kafka consumers in Node.js, schema evolution, exactly-once-ish delivery and backfills.\n\nWhat we look for:\n• Kafka consumers with retries and backpressure\n• Idempotent processing and de-duplication of incoming records\n• PostgreSQL query tuning\n• Scheduled pipelines with monitoring and partial-failure handling",
  },
  {
    key: "monsoon", title: "Full Stack Engineer (Node + React)", location: "Remote, India", mode: "remote", exp: "4+ years",
    source: "lever", score: 74, status: "applied", seen: 10, posted: 11, appliedAgo: 0, followUpIn: 6,
    skills: ["Node.js", "React", "Next.js", "PostgreSQL"],
    reasons: ["Skills: Node.js, PostgreSQL (2/4) +18", "React, Next.js on your learning list +8", "Title matches Node.js +15", "Remote (India) +30", "Experience 4+ yrs overlaps +3"],
    description: "Dashboard and API for usage-based billing. Node.js services, a Next.js admin app, PostgreSQL.",
  },
  {
    key: "backwaters", title: "Node.js Engineer, Integrations", location: "Infopark, Kochi", mode: "onsite", exp: "3-5 years",
    source: "instahyre", score: 82, status: "offer", seen: 30, posted: 32, appliedAgo: 25,
    skills: ["Node.js", "TypeScript", "REST", "Redis"],
    reasons: ["Skills: Node.js, TypeScript, REST, Redis (4/4) +35", "Title matches Node.js +15", "Location: Kochi +30", "Experience 3-5 yrs fits +2"],
    notes: "Offer received. Compare with the Spice Route process before replying.",
    description: "Third-party integrations: ERP, payment gateways and CRMs. Webhook ingestion, retries with backoff, and a mapping layer per partner.",
  },
  {
    key: "harbor", title: "Platform Engineer", location: "Remote, India", mode: "remote", exp: "5-9 years",
    source: "greenhouse", score: 46, status: "rejected", seen: 21, posted: 24, appliedAgo: 18,
    skills: ["Kubernetes", "Terraform", "Docker", "Go"],
    reasons: ["Skills: Docker (1/4) +9", "Remote (India) +30", "Experience 5-9 yrs is above your range +7"],
    description: "Kubernetes platform team. Terraform, Go operators, cluster upgrades.",
  },
  {
    key: "spice", title: "Java Developer", location: "Kakkanad, Kochi", mode: "onsite", exp: "5-8 years",
    source: "infopark", score: 31, status: "not_interested", seen: 6, posted: 7,
    unfit: { reasons: ["wrong_stack", "too_senior"], comment: "Pure Java and Oracle. Node.js is not mentioned anywhere." },
    skills: ["Java", "Spring Boot", "Oracle"],
    reasons: ["Skills: none of your core skills (0/3) +0", "Location: Kochi +30", "Title does not match your keywords +1"],
    description: "Maintain Spring Boot services on an Oracle database.",
  },
  {
    key: "teak", title: "Backend Engineer, Search", location: "Infopark, Kochi", mode: "hybrid", exp: "3-6 years",
    source: "careers", score: 71, status: "new", seen: 1, posted: 2, deadlineIn: 10,
    skills: ["Node.js", "Elasticsearch", "Redis", "PostgreSQL"],
    reasons: ["Skills: Node.js, Redis, PostgreSQL (3/4) +26", "Title matches backend +15", "Location: Kochi +30"],
    description: "Search and ranking API over a few million documents. Indexing pipeline, relevance tuning, caching.",
  },
  {
    key: "lagoon", title: "Junior Backend Developer", location: "Technopark, Trivandrum", mode: "onsite", exp: "0-2 years",
    source: "technopark", score: 38, status: "new", seen: 0, posted: 1,
    skills: ["Node.js", "MongoDB"],
    reasons: ["Skills: Node.js, MongoDB (2/2) +35", "Experience 0-2 yrs is below your range -27", "Location: Trivandrum +30"],
    description: "Entry-level role on the merchant onboarding API.",
  },
  {
    key: "coir", title: "Node.js Intern", location: "Technopark, Trivandrum", mode: "onsite", exp: "0-1 years",
    source: "technopark", score: 58, status: "not_interested", seen: 1, posted: 2,
    unfit: { reasons: ["internship"], comment: 'Post says: "Intern"', auto: true },
    skills: ["Node.js", "MongoDB"],
    reasons: ["Skills: Node.js, MongoDB (2/2) +35", "Location: Trivandrum +30"],
    description: "Six-month internship with the clinic scheduling team.",
  },
  {
    key: "coir", title: "Senior Backend Engineer, Microservices", location: "Remote, India", mode: "remote", exp: "4-8 years", salary: "₹24-32 LPA",
    source: "cutshort", score: 83, status: "new", seen: 0, posted: 0,
    skills: ["Node.js", "Microservices", "Kafka", "Docker", "MongoDB"],
    reasons: ["Skills: Node.js, Microservices, Kafka, Docker, MongoDB (5/5) +35", "Title matches backend +15", "Remote (India) +30", "Experience 4-8 yrs overlaps +3"],
    description: "Split a monolith into services behind an API gateway. Kafka between services, MongoDB per service, Docker everywhere.\n\nWhat we look for:\n• Experience splitting or designing microservices that communicate through events\n• MongoDB replica sets and high availability\n• Containerised deployments with Docker and CI\n• Judgement about when a modular monolith is the better choice",
  },
];

/** The board as the real loader would return it. */
export function demoJobs(today: string): Job[] {
  return ROWS.map((row, index) => {
    const seenAt = `${addDays(today, -row.seen)}T06:${String(10 + index).padStart(2, "0")}:00.000Z`;
    return {
      id: `demo-job-${index + 1}`,
      company_id: COMPANIES[row.key].id,
      title: row.title,
      location: row.location,
      work_mode: row.mode,
      experience_range: row.exp,
      salary: row.salary ?? null,
      posted_date: addDays(today, -row.posted),
      deadline: row.deadlineIn === undefined ? null : addDays(today, row.deadlineIn),
      source: row.source,
      source_url: `${COMPANIES[row.key].website}/jobs/${index + 1}`,
      apply_url: null,
      skills: row.skills,
      match_score: row.score,
      match_reasons: row.reasons,
      status: row.status,
      notes: row.notes ?? null,
      unfit_reasons: row.unfit?.reasons ?? [],
      unfit_comment: row.unfit?.comment ?? null,
      unfit_auto: row.unfit?.auto ?? false,
      applied_date: row.appliedAgo === undefined ? null : addDays(today, -row.appliedAgo),
      follow_up_date: row.followUpIn === undefined ? null : addDays(today, row.followUpIn),
      first_seen_at: seenAt,
      first_seen_run_id: row.seen === 0 ? "demo-run-1" : "demo-run-2",
      updated_at: seenAt,
      company: COMPANIES[row.key],
    };
  });
}

/** Description, status history and work matches for the job drawer. */
export function demoJobDetails(job: Job): JobDetails {
  const index = Number(job.id.replace("demo-job-", "")) - 1;
  const row = ROWS[index];
  const seen = job.first_seen_at;
  const path: JobStatus[] = ["new"];
  if (["shortlisted", "applied", "interview", "offer", "rejected"].includes(job.status)) path.push("shortlisted");
  if (["applied", "interview", "offer", "rejected"].includes(job.status)) path.push("applied");
  if (["interview", "offer"].includes(job.status)) path.push("interview");
  if (!path.includes(job.status)) path.push(job.status);

  const start = Date.parse(seen);
  const history = path
    .map((to, step) => ({
      id: index * 10 + step,
      from_status: step === 0 ? null : path[step - 1],
      to_status: to,
      changed_at: new Date(start + step * 2 * 86_400_000).toISOString(),
    }))
    .reverse();

  return { description: row?.description ?? "", history, workMatches: DEMO_WORK_MATCHES[job.id] ?? [] };
}

export function demoRuns(today: string): CrawlRun[] {
  const run = (id: string, daysAgo: number, found: number, fresh: number, errors: Record<string, string>): CrawlRun => {
    const started = `${addDays(today, -daysAgo)}T01:31:00.000Z`;
    return {
      id,
      trigger: "schedule",
      status: Object.keys(errors).length ? "partial" : "succeeded",
      requested_at: `${addDays(today, -daysAgo)}T01:30:00.000Z`,
      started_at: started,
      finished_at: `${addDays(today, -daysAgo)}T01:36:42.000Z`,
      jobs_found: found,
      jobs_new: fresh,
      source_stats: {
        infopark: { found: 64, kept: 9, new: 1, ms: 18_400 },
        technopark: { found: 58, kept: 7, new: 1, ms: 21_900 },
        cutshort: { found: 40, kept: 11, new: 2, ms: 46_200 },
        instahyre: { found: 36, kept: 6, new: 0, ms: 39_800 },
        greenhouse: { found: 212, kept: 5, new: 0, ms: 6_300 },
        lever: { found: 97, kept: 3, new: 0, ms: 4_100 },
        ashby: { found: 74, kept: 4, new: 1, ms: 3_700 },
        careers: { found: 18, kept: 4, new: 0, ms: 12_600 },
      },
      errors,
      run_url: null,
    };
  };
  return [
    run("demo-run-1", 0, 599, 5, {}),
    run("demo-run-2", 1, 588, 3, { careers: "Teakwood Analytics careers page returned HTTP 503 twice, so it was skipped this run." }),
  ];
}

export function demoProfile(): Profile {
  return {
    user_id: "demo-user",
    keywords: ["node", "nodejs", "nestjs", "typescript", "backend", "full stack", "mern"],
    core_skills: ["Node.js", "NestJS", "TypeScript", "JavaScript", "Express", "Kafka", "Redis", "Docker", "MongoDB", "PostgreSQL", "Microservices", "REST"],
    learning_skills: ["React", "Next.js", "AWS"],
    locations: ["Kochi", "Trivandrum", "Bengaluru", "Gurugram", "Pune", "Hyderabad"],
    remote_ok: true,
    exp_min: 3,
    exp_max: 6,
    excluded_companies: [],
    watchlist: [
      { name: "Backwaters Tech", careers_url: "https://backwaters.example.com/careers" },
      { name: "Harbor Payments", ats: "greenhouse", slug: "harbor" },
      { name: "Monsoon Cloud", ats: "ashby", slug: "monsoon" },
    ],
    sources: ["infopark", "technopark", "cutshort", "instahyre", "shine", "himalayas", "greenhouse", "lever", "ashby", "careers"],
    min_score: 55,
    lookback_days: 6,
    email_sending: false,
    previous_ctc: null,
    expected_ctc_min: null,
    expected_ctc_max: null,
  };
}
