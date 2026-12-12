import type { Profile, RawJob } from "../types.ts";

/**
 * Posts that can never be a fit, whatever they score. A matching new job is
 * still saved, under "Not a fit" with the reason and the wording that matched,
 * so a wrong rule is visible and can be undone on the board.
 *
 * Keep rules narrow: a missed post costs one click, a wrong match hides a job.
 * Reason ids match UNFIT_REASONS in src/job-tracker/lib/types.ts.
 */
export type UnfitReason = "women_only" | "internship" | "outdated";
export type Unfit = { reasons: UnfitReason[]; comment: string };

const WOMEN = String.raw`(?:females?|women|woman|ladies|lady|girls)`;
const PEOPLE = String.raw`(?:\s+(?:candidates?|applicants?|developers?|engineers?|professionals?|freshers?))?`;

const WOMEN_ONLY = [
  // "only female candidates", "exclusively for women"; not "not only women".
  new RegExp(String.raw`(?<!\bnot\s)\b(?:only|exclusively|strictly)\s+(?:for\s+|open\s+to\s+|hiring\s+|looking\s+for\s+)?${WOMEN}\b${PEOPLE}`, "i"),
  // "female candidates only", "women-only drive"; not "women only make up 20%".
  new RegExp(String.raw`\b${WOMEN}${PEOPLE}[\s-]+only\b(?=\s*(?:$|[).,:;!|\]\n-]|(?:hiring|drive|role|position|job|opening|can|may|should|need|apply)\b))`, "i"),
  new RegExp(String.raw`\bgender\s*(?:preference|required)?\s*[:\-–]\s*(?:only\s+)?${WOMEN}\b(?!\s*(?:/|,|or\b|and\b|&))`, "i"),
];
const WOMEN_ONLY_TITLE = [
  new RegExp(String.raw`[(\[]\s*${WOMEN}${PEOPLE}\s*[)\]]`, "i"),
  /\b(?:women|female)\s+(?:returnees?|hiring|drive)\b|\b(?:hiring|drive)\s+for\s+women\b/i,
];

const INTERN_TITLE = /\b(?:interns?|internship|trainee|apprentice(?:ship)?)\b/i;
const FRESHER_TITLE = /\bfreshers?\b/i;
// The post calls itself an internship; "mentor interns" does not.
const INTERN_TEXT =
  /\bthis is an?\s+(?:[\w-]+\s+){0,3}internship\b|\b(?:internship duration|duration of (?:the )?internship|internship stipend)\b|\bjob type\s*:\s*internship\b/i;

const OUTDATED = [
  // "this position is closed"; not "until the position is filled", "closed to ...".
  /(?<!\b(?:until|till|once|when|after|if|before|unless)\s)\b(?:this|the)\s+(?:position|job|role|vacancy|opening|posting)\s+(?:has been|has|is|was)\s+(?:now\s+|already\s+)?(?:closed|filled|expired|no longer (?:available|open|active))\b(?!\s+(?:to|by|for)\b|-)/i,
  /(?<!\b(?:until|once|when|if)\s(?:we are\s)?)\bno longer accepting applications\b/i,
  /(?<!\b(?:until|once|when|after|if)\s)\bapplications?\s+(?:are|is|have been|has been)\s+(?:now\s+)?closed\b/i,
];
const OUTDATED_TITLE = /[(\[]\s*(?:position\s+)?(?:closed|filled|expired)\s*[)\]]/i;

function firstMatch(text: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[0].replace(/\s+/g, " ").trim();
  }
  return null;
}

export function checkFit(
  job: Pick<RawJob, "title" | "description" | "expMax">,
  profile: Pick<Profile, "exp_min">,
): Unfit | null {
  const { title } = job;
  const text = job.description ?? "";
  // "Fresher to 5 years" still covers you.
  const coversYou = typeof job.expMax === "number" && job.expMax >= profile.exp_min;

  const hits: [UnfitReason, string | null][] = [
    ["women_only", firstMatch(title, [...WOMEN_ONLY_TITLE, ...WOMEN_ONLY]) ?? firstMatch(text, WOMEN_ONLY)],
    [
      "internship",
      firstMatch(title, [INTERN_TITLE]) ?? (coversYou ? null : firstMatch(title, [FRESHER_TITLE])) ?? firstMatch(text, [INTERN_TEXT]),
    ],
    ["outdated", firstMatch(title, [OUTDATED_TITLE, ...OUTDATED]) ?? firstMatch(text, OUTDATED)],
  ];
  const found = hits.filter((hit): hit is [UnfitReason, string] => hit[1] !== null);
  if (found.length === 0) return null;
  return {
    reasons: found.map(([reason]) => reason),
    comment: `Post says: ${found.map(([, words]) => `"${words}"`).join(", ")}`,
  };
}
