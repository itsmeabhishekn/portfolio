import { canonicalPlace, locationInfo } from "../parse/location.ts";
import { canonicalSkill, extractSkills } from "../parse/skills.ts";
import type { Profile, RawJob } from "../types.ts";
import { matchesKeyword, wantsAustralia } from "./relevance.ts";

export type ScoreResult = {
  score: number;
  reasons: string[];
  /** Canonical skills found in the post. */
  skills: string[];
  locationPoints: number;
};

export const WEIGHTS = { skills: 35, title: 15, location: 30, experience: 20 } as const;
export const OFF_TRACK_PENALTY = 25;

const OFF_TRACK_TITLE =
  /\b(java(?!\s*script)|python|\.net|c#|golang|php|laravel|ruby|salesforce|servicenow|sap|qa|test(?:er|ing)?|automation|security|devops|sre|data (?:engineer|scientist|analyst)|machine learning|ml|ai\/ml|database|dba|android|ios|flutter|embedded|ui\/ux|designer|support|angular)\b/i;
// Skills too broad to prove the title is in your lane.
const GENERIC_SKILLS = new Set(["JavaScript", "REST", "Microservices", "SQL"]);

/**
 * "Java Full Stack" or "QA Engineer" lists your skills in passing, but the job
 * is another specialism. Returns that specialism unless the title also names
 * your stack. Job boards use it to skip such posts without opening them.
 */
export function otherStack(title: string, profile: Pick<Profile, "core_skills">): string | null {
  const other = title.match(OFF_TRACK_TITLE)?.[0];
  if (!other) return null;
  const core = new Set(profile.core_skills.map(canonicalSkill));
  return extractSkills(title).some((s) => core.has(s) && !GENERIC_SKILLS.has(s)) ? null : other.trim();
}

const titleCase = (place: string) => place.replace(/\b\w/g, (c) => c.toUpperCase());

export function scoreSkills(job: Pick<RawJob, "title" | "skills" | "description">, profile: Profile) {
  const skills = [
    ...new Set([...(job.skills ?? []).map(canonicalSkill), ...extractSkills(job.title, job.description)]),
  ];
  const core = new Set(profile.core_skills.map(canonicalSkill));
  const learning = new Set(profile.learning_skills.map(canonicalSkill));
  const matchedCore = skills.filter((s) => core.has(s));
  const matchedLearning = skills.filter((s) => learning.has(s) && !core.has(s));
  const missing = skills.filter((s) => !core.has(s) && !learning.has(s));
  const reasons: string[] = [];

  let points = 0;
  if (skills.length === 0) {
    reasons.push("No skills listed in the post +0");
  } else {
    // Long wish-lists should not punish a good match: count at most 6.
    const denominator = Math.min(skills.length, 6);
    const weight = matchedCore.length + 0.5 * matchedLearning.length;
    points = Math.round(WEIGHTS.skills * Math.min(1, weight / denominator));
    const matched = [...matchedCore, ...matchedLearning];
    reasons.push(
      matched.length > 0
        ? `Skills: ${matched.join(", ")} (${matched.length} of ${skills.length}) +${points}`
        : `Skills: none of yours (0 of ${skills.length}) +0`,
    );
    if (missing.length > 0) reasons.push(`Also asks for: ${missing.slice(0, 6).join(", ")}`);
  }

  const keyword = matchesKeyword(job.title, profile.keywords);
  if (keyword) {
    points += WEIGHTS.title;
    reasons.push(`Title matches "${keyword}" +${WEIGHTS.title}`);
  }

  const offTrack = otherStack(job.title, profile);
  if (offTrack) {
    points -= OFF_TRACK_PENALTY;
    reasons.push(`Title points to ${offTrack}, not your stack -${OFF_TRACK_PENALTY}`);
  }
  return { points, reasons, skills };
}

export function scoreLocation(job: Pick<RawJob, "location" | "workMode">, profile: Profile) {
  const wanted = new Set(profile.locations.map(canonicalPlace));
  const info = locationInfo(job.location, job.workMode);
  const hit = info.places.find((place) => wanted.has(place));
  const full = WEIGHTS.location;

  if (hit) return { points: full, reason: `Location: ${titleCase(hit)} +${full}` };
  if (info.remote && profile.remote_ok) {
    if (info.remoteAustralia && wantsAustralia(profile)) return { points: full, reason: `Remote in Australia +${full}` };
    if (info.remoteAbroadOnly) return { points: 10, reason: "Remote, but for another region +10" };
    return { points: full, reason: `Remote +${full}` };
  }
  if (info.inKerala) return { points: 15, reason: "Elsewhere in Kerala +15" };
  if (info.places.length === 0) {
    return { points: 10, reason: job.location ? `Location unclear (${job.location}) +10` : "Location not stated +10" };
  }
  return { points: 0, reason: `Location: ${info.places.map(titleCase).join(", ")} (not on your list) +0` };
}

export function scoreExperience(job: Pick<RawJob, "expMin" | "expMax">, profile: Profile) {
  const full = WEIGHTS.experience;
  const min = job.expMin ?? null;
  const max = job.expMax ?? null;
  if (min === null && max === null) return { points: 10, reason: "Experience not stated +10" };

  const jobMin = min ?? 0;
  // "4+ yrs" is open ended; treat it as a 4-8 band.
  const jobMax = max ?? jobMin + 4;
  const label = max === null ? `${jobMin}+ yrs` : `${jobMin}-${jobMax} yrs`;

  if (jobMin <= profile.exp_max && jobMax >= profile.exp_min) {
    const inside = jobMin >= profile.exp_min && jobMax <= profile.exp_max;
    return { points: full, reason: `Experience ${label} ${inside ? "fits" : "overlaps"} +${full}` };
  }
  if (jobMin > profile.exp_max) {
    return jobMin - profile.exp_max <= 1
      ? { points: 10, reason: `Experience ${label} is a stretch +10` }
      : { points: 0, reason: `Experience ${label} is too senior +0` };
  }
  return profile.exp_min - jobMax <= 1
    ? { points: 10, reason: `Experience ${label} is a bit junior +10` }
    : { points: 0, reason: `Experience ${label} is too junior +0` };
}

/** 0-100 from skill overlap (50), location fit (30) and experience fit (20). */
export function scoreJob(job: RawJob, profile: Profile): ScoreResult {
  const skills = scoreSkills(job, profile);
  const location = scoreLocation(job, profile);
  const experience = scoreExperience(job, profile);
  const score = Math.max(0, Math.min(100, skills.points + location.points + experience.points));
  return {
    score,
    reasons: [...skills.reasons, location.reason, experience.reason],
    skills: skills.skills,
    locationPoints: location.points,
  };
}
