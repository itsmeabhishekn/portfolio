export type Experience = { min: number | null; max: number | null; text: string };

const NUM = String.raw`(\d{1,2}(?:\.\d)?)`;
const YRS = String.raw`(?:yrs?|years?)`;
const UNIT = String.raw`(months?|mos?|yrs?|years?)`;

const RANGE = new RegExp(`${NUM}\\s*${UNIT}?\\s*(?:-|–|—|to)\\s*${NUM}\\s*\\+?\\s*${YRS}`, "i");
const PLUS = new RegExp(`${NUM}\\s*\\+\\s*${YRS}`, "i");
const MINIMUM = new RegExp(`(?:minimum|min\\.?|at\\s*least|atleast)\\s*(?:of\\s*)?${NUM}\\s*${YRS}`, "i");
const LABELLED = new RegExp(`(?:experience|exp)\\s*(?:required)?\\s*[:\\-–]?\\s*${NUM}\\s*${YRS}`, "i");
const YEARS_OF = new RegExp(`${NUM}\\s*${YRS}\\s*(?:of\\s*)?(?:relevant\\s*|hands-on\\s*|professional\\s*|industry\\s*)?(?:experience|exp)`, "i");

function format(min: number | null, max: number | null): string {
  if (min === null && max === null) return "";
  if (max === null) return `${min}+ yrs`;
  if (min === max) return `${min} yrs`;
  return `${min ?? 0}-${max} yrs`;
}

function one(text: string): Experience | null {
  if (/\bfreshers?\b/i.test(text) && !/\d\s*\+?\s*yrs?|\d\s*\+?\s*years?/i.test(text)) {
    return { min: 0, max: 1, text: "Fresher" };
  }

  const range = text.match(RANGE);
  if (range) {
    let min = Number(range[1]);
    const max = Number(range[3]);
    if (range[2] && /^mo/i.test(range[2])) min = Math.round((min / 12) * 10) / 10;
    if (max >= min && max <= 40) return { min, max, text: format(min, max) };
  }

  for (const re of [PLUS, MINIMUM, LABELLED, YEARS_OF]) {
    const match = text.match(re);
    if (match) {
      const min = Number(match[1]);
      if (min <= 40) return { min, max: null, text: format(min, null) };
    }
  }
  return null;
}

/**
 * Pulls an experience range out of free text. Earlier inputs win, so pass the
 * most specific field first: (explicit field, title, description).
 */
export function parseExperience(...inputs: (string | null | undefined)[]): Experience {
  for (const input of inputs) {
    if (!input) continue;
    const found = one(input.replace(/\s+/g, " "));
    if (found) return found;
  }
  return { min: null, max: null, text: "" };
}

/** schema.org experienceRequirements: {"monthsOfExperience": 36}. */
export function experienceFromLd(value: unknown): Experience | null {
  if (!value || typeof value !== "object") return null;
  const months = Number((value as { monthsOfExperience?: unknown }).monthsOfExperience);
  if (!Number.isFinite(months) || months <= 0) return null;
  const min = Math.round((months / 12) * 10) / 10;
  return { min, max: null, text: format(min, null) };
}
