import { canonicalSkill, extractSkills, mentionsSkill } from "../parse/skills.ts";
import { AUSTRALIAN_PLACES, canonicalPlace, locationInfo } from "../parse/location.ts";
import type { Profile, RawJob, WorkMode } from "../types.ts";
import { normalizeCompany } from "./dedupe.ts";

const compact = (text: string) => text.toLowerCase().replace(/[^a-z0-9+#]+/g, "");

/** Does the text contain one of the keywords? Tolerates "Node.js"/"nodejs"/"node js". */
export function matchesKeyword(text: string, keywords: string[]): string | null {
  const lowerText = text.toLowerCase();
  const compactText = compact(text);
  for (const raw of keywords) {
    const keyword = raw.trim();
    if (!keyword) continue;
    // Known skills use their alias pattern; anything else is a word match.
    if (mentionsSkill(canonicalSkill(keyword), lowerText)) return keyword;
    const k = compact(keyword);
    if (k.length >= 4 ? compactText.includes(k) : new RegExp(`\\b${k}\\b`).test(lowerText)) {
      return keyword;
    }
  }
  return null;
}

const GENERIC_ENGINEERING =
  /\b(software|backend|back[-\s]?end|full[-\s]?stack|web|developer|engineer|sde|programmer|application)\b/i;
const NOT_ENGINEERING =
  /\b(sales|marketing|recruiter|hr\b|human resources|accountant|designer|seo|content writer|telecaller|business development|bde|customer support|counsell?or|teacher|nurse)\b/i;

/**
 * Worth keeping? The title names a keyword, or it is a generic engineering
 * title and the post lists one of your top skills.
 */
export function isRelevant(job: Pick<RawJob, "title" | "skills" | "description">, profile: Profile): boolean {
  if (NOT_ENGINEERING.test(job.title)) return false;
  if (matchesKeyword(job.title, profile.keywords)) return true;
  if (!GENERIC_ENGINEERING.test(job.title)) return false;
  const top = profile.core_skills.slice(0, 3).map(canonicalSkill);
  const skills = new Set([...(job.skills ?? []).map(canonicalSkill), ...extractSkills(job.description)]);
  return top.some((skill) => skills.has(skill));
}

/** Cheap check on listing titles before fetching detail pages. */
export function isRelevantTitle(title: string, profile: Profile): boolean {
  if (NOT_ENGINEERING.test(title)) return false;
  return matchesKeyword(title, profile.keywords) !== null || GENERIC_ENGINEERING.test(title);
}

/** Does the profile list a place in Australia? Then remote roles open to Australia fit too. */
export const wantsAustralia = (profile: Pick<Profile, "locations">) =>
  profile.locations.some((place) => AUSTRALIAN_PLACES.has(canonicalPlace(place)));

/** Strict location check for big boards: one of your places, or remote that includes India (or Australia, if listed). */
export function fitsProfileLocation(
  location: string | null | undefined,
  workMode: WorkMode | undefined,
  profile: Profile,
): boolean {
  const info = locationInfo(location, workMode);
  const wanted = new Set(profile.locations.map(canonicalPlace));
  if (info.places.some((place) => wanted.has(place))) return true;
  if (profile.remote_ok && info.remoteAustralia && wantsAustralia(profile)) return true;
  return profile.remote_ok && info.remote && !info.remoteAbroadOnly;
}

export function isExcludedCompany(company: string, profile: Profile): boolean {
  const name = normalizeCompany(company);
  return profile.excluded_companies.some((excluded) => {
    const other = normalizeCompany(excluded);
    return other.length > 0 && (name === other || name.startsWith(`${other} `));
  });
}
