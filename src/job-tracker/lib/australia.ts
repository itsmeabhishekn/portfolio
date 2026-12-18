/**
 * Jobs in Australia, where you have full work rights (valid until 2028, no
 * sponsorship needed). The board gives them a glow. Mirrors the crawler's
 * place words in job-crawler/src/parse/location.ts.
 */
const AU_WORDS =
  /\b(australia|australian|new south wales|nsw|sydney|melbourne|brisbane|canberra|adelaide|hobart|gold coast|parramatta|macquarie park|north ryde|chatswood|barangaroo|gosford|central coast|lake macquarie|maitland|hunter valley)\b/i;
// Case-sensitive, so "au" inside other words or "aus" in prose does not count.
const AU_CODES = /\b(AU|AUS|ANZ)\b/;
// Newcastle in NSW, not Newcastle upon Tyne.
const NEWCASTLE = /\bnewcastle\b/i;
const NOT_NSW = /\b(upon|under|uk|united kingdom|england|tyne|ireland|south africa)\b/i;

export const WORK_RIGHTS_NOTE = "Australia: you have full work rights until 2028, no sponsorship needed";

export function isInAustralia(location: string | null | undefined): boolean {
  if (!location) return false;
  return AU_WORDS.test(location) || AU_CODES.test(location) || (NEWCASTLE.test(location) && !NOT_NSW.test(location));
}
