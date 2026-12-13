import type { Profile } from "@job-tracker/lib/types";

type Pay = Pick<Profile, "previous_ctc" | "expected_ctc_min" | "expected_ctc_max">;

const MENTION = /(?:(?:current|expected|present|previous|last(?: drawn)?)[\s/&]*(?:and\s+expected\s+)?(?:ctc|salary|compensation|package|remuneration)|\be?ctc\b(?=\s*(?:details|expectation))|\bcctc\b|\bectc\b|salary\s+expectations?)/gi;
/** "expected CTC of ₹6-8 LPA": the company's own offer, not a question. "5. Location" is a list number. */
const OFFER = /^[\s:.\-–]*(?:of|is|range|between|up\s*to|from)?[\s:]*(?:₹|rs\b\.?|inr\b|\d+(?![.)]\s|\d))/i;

/** Does the post ask applicants to state their salary? */
export function asksForSalary(post: string): boolean {
  return [...post.matchAll(MENTION)].some((match) => !OFFER.test(post.slice(match.index + match[0].length)));
}

/** "Previous CTC: 6 LPA. Expected CTC: 8–10 LPA, open to discussion." Empty until you fill in Settings. */
export function salaryLine({ previous_ctc, expected_ctc_min, expected_ctc_max }: Pay): string {
  const range = [...new Set([expected_ctc_min, expected_ctc_max].filter((n): n is number => Boolean(n)))].sort((a, b) => a - b);
  return [
    previous_ctc ? `Previous CTC: ${previous_ctc} LPA.` : "",
    range.length > 0 ? `Expected CTC: ${range.join("–")} LPA, open to discussion.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export const hasSalaryLine = (body: string) => /\b(previous|expected) ctc:/i.test(body);
