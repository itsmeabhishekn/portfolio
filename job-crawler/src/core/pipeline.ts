import type { Profile, RawJob } from "../types.ts";
import { dedupeJobs, dedupeKey, normalizeCompany } from "./dedupe.ts";
import { isExcludedCompany, isRelevant, isRelevantTitle } from "./relevance.ts";
import { scoreJob } from "./score.ts";

export type ScoredJob = RawJob & {
  dedupeKey: string;
  companyKey: string;
  score: number;
  reasons: string[];
  skills: string[];
};

export type PipelineCounts = { found: number; kept: number; excluded: number; irrelevant: number; wrongPlace: number };

/**
 * Raw adapter output -> jobs worth storing: drops excluded companies,
 * irrelevant titles and jobs that are clearly in another city, then scores.
 */
export function processJobs(raw: RawJob[], profile: Profile): { jobs: ScoredJob[]; counts: PipelineCounts } {
  const counts: PipelineCounts = { found: raw.length, kept: 0, excluded: 0, irrelevant: 0, wrongPlace: 0 };
  const scored: ScoredJob[] = [];
  for (const job of raw) {
    if (isExcludedCompany(job.company, profile)) {
      counts.excluded += 1;
      continue;
    }
    if (!(job.titleOnly ? isRelevant(job, profile) || isRelevantTitle(job.title, profile) : isRelevant(job, profile))) {
      counts.irrelevant += 1;
      continue;
    }
    const result = scoreJob(job, profile);
    if (result.locationPoints === 0) {
      counts.wrongPlace += 1;
      continue;
    }
    scored.push({
      ...job,
      dedupeKey: dedupeKey(job),
      companyKey: normalizeCompany(job.company),
      score: result.score,
      reasons: result.reasons,
      skills: result.skills,
    });
  }
  const jobs = dedupeJobs(scored);
  counts.kept = jobs.length;
  return { jobs, counts };
}
