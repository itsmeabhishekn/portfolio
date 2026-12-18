import type { WorkMode } from "../types.ts";

/** Canonical place -> words that mean it. Order matters only for display. */
const PLACES: [string, RegExp][] = [
  // "Infopark" alone is not enough: it also has Thrissur and Cherthala campuses.
  ["kochi", /\b(kochi|cochin|ernakulam|kakkanad|kalamassery|smart\s*city\s*kochi|edappally|vyttila)\b/i],
  ["trivandrum", /\b(trivandrum|thiruvananthapuram|technopark|kazhakoottam|technocity|tvm)\b/i],
  ["kozhikode", /\b(kozhikode|calicut|cyberpark)\b/i],
  ["thrissur", /\bthrissur\b/i],
  ["kollam", /\bkollam\b/i],
  ["alappuzha", /\b(alappuzha|alleppey|cherthala)\b/i],
  ["kerala", /\bkerala\b/i],
  ["bengaluru", /\b(bengaluru|bangalore)\b/i],
  ["chennai", /\bchennai\b/i],
  ["hyderabad", /\b(hyderabad|secunderabad|gachibowli|hitec city)\b/i],
  ["pune", /\b(pune|hinjewadi|pimpri|chinchwad)\b/i],
  ["mumbai", /\b(mumbai|navi mumbai|thane)\b/i],
  // "Delhi NCR" covers Gurugram too, so it counts for both.
  ["gurugram", /\b(gurugram|gurgaon|ncr)\b/i],
  ["noida", /\bnoida\b/i],
  ["delhi", /\bdelhi\b/i],
  ["coimbatore", /\bcoimbatore\b/i],
  ["ahmedabad", /\bahmedabad\b/i],
  ["kolkata", /\bkolkata\b/i],
  ["jaipur", /\bjaipur\b/i],
  // Sydney and the Newcastle (NSW) area, where you have full work rights.
  ["sydney", /\b(sydney|parramatta|macquarie park|north ryde|chatswood|barangaroo|pyrmont|ultimo|surry hills|st leonards|eveleigh)\b/i],
  // Not Newcastle upon Tyne or Newcastle-under-Lyme in England.
  ["newcastle", /\b(?:newcastle\b(?![\s-]*(?:upon|under)\b)(?![^;|]*\b(?:uk|united kingdom|england|tyne|ireland|south africa|kwazulu)\b)|hunter valley|hunter region|lake macquarie|maitland)\b/i],
  ["central coast", /\b(gosford|central coast,?\s*(?:nsw|new south wales|australia)|wyong|erina)\b/i],
];

const KERALA = new Set(["kochi", "trivandrum", "kozhikode", "thrissur", "kollam", "alappuzha", "kerala"]);
// For location fields ("Remote", "Anywhere").
const REMOTE_RE = /\b(remote|work\s*from\s*home|wfh|anywhere|telecommute)\b/i;
// For descriptions, where "remote" must be about the job, not "remote teams".
const REMOTE_JOB_RE = /\b(fully\s+remote|100%\s+remote|remote\s+(?:role|position|job|work|opportunity|first|friendly)|work\s*from\s*home|wfh|work\s+mode\s*:?\s*remote|location\s*:?\s*remote|\(remote\)|-\s*remote\b|\|\|?\s*remote)/i;
const ABROAD_WORDS = /\b(united states|u\.s\.|canada|united kingdom|europe|emea|amer|americas|latam|germany|poland|ireland|netherlands|spain|france|portugal|australia|new zealand|singapore|japan|brazil|mexico|dubai|uae|saudi|riyadh|london|new york|san francisco|seattle|toronto|vancouver|manila|philippines|vietnam|indonesia|malaysia|thailand)\b/i;
// "Hybrid" or "Full time" in a location list is not an office.
const WORK_MODE_ONLY = /^(?:hybrid|on[-\s]?site|in[-\s]office|full[-\s]?time|part[-\s]?time|contract)$/i;
// Case-sensitive so "join us" is not read as the United States.
const ABROAD_CODES = /\b(US|USA|UK|EU)\b/;
// "Texas Remote", "Remote - California": US boards often name only the state.
const US_STATES =
  /\b(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|wisconsin|wyoming)\b/i;
const isAbroad = (text: string) => ABROAD_WORDS.test(text) || ABROAD_CODES.test(text) || US_STATES.test(text);
const INDIA_RE = /\b(india|apac|asia|global|globally|worldwide|anywhere)\b/i;
// Australia, for remote roles you can take from there and for the board's highlight.
const AUSTRALIA_RE =
  /\b(australia|australian|new south wales|nsw|sydney|melbourne|brisbane|canberra|adelaide|hobart|gold coast|perth,?\s*(?:wa|western australia)|anz)\b/i;
const AUSTRALIA_CODES = /\b(AU|AUS|ANZ)\b/;
export const mentionsAustralia = (text: string) => AUSTRALIA_RE.test(text) || AUSTRALIA_CODES.test(text);
/** Places in Australia; a profile with one of them takes remote roles open to Australia. */
export const AUSTRALIAN_PLACES = new Set(["sydney", "newcastle", "central coast"]);

export function canonicalPlace(name: string): string {
  for (const [place, re] of PLACES) if (re.test(name)) return place;
  return name.trim().toLowerCase();
}

export function placesIn(text: string | null | undefined): string[] {
  if (!text) return [];
  return PLACES.filter(([, re]) => re.test(text)).map(([place]) => place);
}

/**
 * Work mode from short fields (location, title) or a description. A bare
 * "remote" counts in short fields only; descriptions need a clearer phrase.
 */
export function detectWorkMode(...texts: (string | null | undefined)[]): WorkMode {
  const joined = texts.filter(Boolean).join(" ");
  const short = texts.filter((t) => t && t.length <= 160).join(" ");
  if (/\bhybrid\b/i.test(joined)) return "hybrid";
  if ((REMOTE_RE.test(short) || REMOTE_JOB_RE.test(joined)) && !/\bnot\s+remote\b|\bno\s+remote\b/i.test(joined)) return "remote";
  if (/\b(on[-\s]?site|work\s*from\s*office|wfo|in[-\s]office)\b/i.test(joined)) return "onsite";
  return "unknown";
}

export type LocationInfo = {
  places: string[];
  remote: boolean;
  /** Remote but only for other countries (e.g. "Remote, United States"). */
  remoteAbroadOnly: boolean;
  /** Remote and open to Australia ("Remote, Australia", "Remote - ANZ"). */
  remoteAustralia: boolean;
  inKerala: boolean;
};

export function locationInfo(location: string | null | undefined, workMode: WorkMode = "unknown"): LocationInfo {
  const text = location ?? "";
  const places = placesIn(text);
  const remote = workMode === "remote" || REMOTE_RE.test(text);
  const parts = text.split(/[;|/]|,(?=\s*remote)/i).map((s) => s.trim());
  const segments = parts.filter((s) => REMOTE_RE.test(s));
  // "Remote" on its own, next to an office: ATS boards mean remote from that
  // office's country ("San Francisco; Remote", "Manila; Remote").
  const bare = segments.length > 0 && segments.every((s) => !s.replace(REMOTE_RE, "").replace(/[^a-z]+/gi, ""));
  const offices = parts.filter((s) => s && !REMOTE_RE.test(s) && !WORK_MODE_ONLY.test(s));
  const remoteAbroadOnly =
    remote &&
    places.length === 0 &&
    !INDIA_RE.test(text) &&
    ((segments.length > 0 && segments.every(isAbroad)) || (bare && offices.length > 0));
  return {
    places,
    remote,
    remoteAbroadOnly,
    // A bare "Remote" takes its country from the offices listed with it.
    remoteAustralia: remote && (bare || segments.length === 0 ? mentionsAustralia(text) : segments.some(mentionsAustralia)),
    inKerala: places.some((p) => KERALA.has(p)),
  };
}

/** Location part of the dedupe key: "kochi", "kochi+trivandrum", "remote". */
export function locationKey(location: string | null | undefined, workMode: WorkMode = "unknown"): string {
  const info = locationInfo(location, workMode);
  // "Kochi, Kerala" and "Kochi" are the same place: drop the state when a city is named.
  const places = info.places.filter((place) => place !== "kerala" || info.places.length === 1);
  if (places.length > 0) return [...new Set(places)].sort().join("+");
  if (info.remote) return "remote";
  return (location ?? "")
    .toLowerCase()
    .split(/[,;(]/)[0]
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
