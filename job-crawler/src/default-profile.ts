import type { Profile } from "./types.ts";

/**
 * Used for DRY_RUN without Supabase and in tests. The live profile is the
 * public.job_profile row, whose column defaults (in the migration) match this.
 */
export const DEFAULT_PROFILE: Profile = {
  keywords: ["node", "nodejs", "nestjs", "typescript", "backend", "full stack", "mern"],
  core_skills: [
    "Node.js", "NestJS", "TypeScript", "JavaScript", "Express", "Kafka",
    "Redis", "Docker", "MongoDB", "PostgreSQL", "Microservices", "REST",
  ],
  learning_skills: ["React", "Next.js", "AWS"],
  locations: ["Kochi", "Trivandrum"],
  remote_ok: true,
  exp_min: 3,
  exp_max: 6,
  excluded_companies: [],
  watchlist: [
    { name: "Fingent", careers_url: "https://www.fingent.com/careers/" },
    { name: "Travancore Analytics", careers_url: "https://www.travancoreanalytics.com/careers/" },
    { name: "IBS Software", careers_url: "https://careers.ibsplc.com/" },
    { name: "GitLab", ats: "greenhouse", slug: "gitlab" },
    { name: "MongoDB", ats: "greenhouse", slug: "mongodb" },
    { name: "Elastic", ats: "greenhouse", slug: "elastic" },
    { name: "Razorpay", ats: "greenhouse", slug: "razorpaysoftwareprivatelimited" },
    { name: "Zeta", ats: "lever", slug: "zeta" },
    { name: "CRED", ats: "lever", slug: "cred" },
    { name: "Paytm", ats: "lever", slug: "paytm" },
    { name: "Supabase", ats: "ashby", slug: "supabase" },
    { name: "PostHog", ats: "ashby", slug: "posthog" },
    { name: "Plane", ats: "ashby", slug: "plane" },
  ],
  sources: ["infopark", "technopark", "cutshort", "instahyre", "greenhouse", "lever", "ashby", "careers"],
  min_score: 40,
  lookback_days: 21,
};
