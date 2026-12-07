import { locationKey } from "../parse/location.ts";
import type { RawJob } from "../types.ts";

const COMPANY_SUFFIXES =
  /\b(private|pvt|limited|ltd|llp|llc|inc|incorporated|corp|corporation|co|company|gmbh|plc|technologies|technology|tech|solutions|software|systems|services|labs|india|global|international|infotech|infosoft|it)\b/g;

/** "ATEAM INFOSOFT SOLUTIONS PRIVATE LIMITED" -> "ateam". */
export function normalizeCompany(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9& ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const stripped = base.replace(COMPANY_SUFFIXES, " ").replace(/\s+/g, " ").trim();
  // A name made only of suffix words ("Tech Solutions") keeps its full form.
  return stripped || base;
}

/** "Sr. Node JS Developer (Exp:3Yrs-6 Yrs) Nos-13" -> "senior nodejs developer". */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\b(nos?|openings?|positions?)\s*[-:.]?\s*\d+\b/g, " ")
    .replace(/\b(exp|experience)\b\s*[:\-]?\s*(?:[\d.+\s\-–]|\bto\b)*\s*(yrs?|years?)?/g, " ")
    .replace(/\d+\s*\+?\s*(yrs?|years?)/g, " ")
    .replace(/\bnode[\s.]*js\b|\bnode\b/g, "nodejs")
    .replace(/\bnest[\s.]*js\b/g, "nestjs")
    .replace(/\breact[\s.]*js\b/g, "react")
    .replace(/\bsr\b\.?/g, "senior")
    .replace(/\bjr\b\.?/g, "junior")
    .replace(/\b(engg|engr)\b/g, "engineer")
    .replace(/[^a-z0-9+# ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function dedupeKey(job: Pick<RawJob, "company" | "title" | "location" | "workMode">): string {
  return [
    normalizeCompany(job.company),
    normalizeTitle(job.title),
    locationKey(job.location, job.workMode),
  ].join("|");
}

/** Drop repeats within one crawl; the richer record (longer description) wins. */
export function dedupeJobs<T extends RawJob>(jobs: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const job of jobs) {
    const key = dedupeKey(job);
    const existing = byKey.get(key);
    if (!existing || (job.description?.length ?? 0) > (existing.description?.length ?? 0)) {
      byKey.set(key, job);
    }
  }
  return [...byKey.values()];
}
