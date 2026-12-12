/**
 * Contact details written in a job post: emails and phone numbers.
 * Only what the text says; nothing is looked up or guessed.
 */
export type PostContacts = { emails: string[]; phones: string[] };

const EMAIL = /[a-z0-9][a-z0-9._%+-]*@(?:[a-z0-9-]+\.)+[a-z]{2,}/gi;

/** "hr [at] acme [dot] com" and "hr @ acme.com" -> "hr@acme.com". Bare "at"/"dot" words are left alone. */
function unmask(text: string): string {
  return text
    .replace(/\s*[[({]\s*at\s*[\])}]\s*/gi, "@")
    .replace(/\s*[[({]\s*dot\s*[\])}]\s*/gi, ".")
    .replace(/([a-z0-9]) ?@ ?(?=(?:[a-z0-9-]+\.)+[a-z]{2,})/gi, "$1@");
}

/** Indian mobiles (with or without +91/0), Indian landlines with an STD code, and +country numbers. */
const PHONES = [
  /(?<![\w.+-])(?:(?:\+|00)?91[\s-]*|0)?[6-9]\d(?:[\s-]?\d){8}(?![\w-]|\.\d)/g,
  /(?<![\w.+-])(?:\+91[\s-]*)?\(?0\d{2,4}\)?[\s-]\d{3,4}[\s-]?\d{3,4}(?![\w-]|\.\d)/g,
  /(?<![\w.])\+(?!91)\d{1,3}[\s-]?\(?\d{1,4}\)?(?:[\s-]?\d{2,4}){2,4}(?![\w-]|\.\d)/g,
];

/** Same number written two ways ("+91 98470 12345", "09847012345") counts once. */
const phoneKey = (phone: string) => phone.replace(/\D/g, "").slice(-10);

export function extractContacts(text: string): PostContacts {
  const emails = new Set([...unmask(text).matchAll(EMAIL)].map((match) => match[0].toLowerCase()));
  const phones = new Map<string, string>();
  for (const pattern of PHONES) {
    for (const [match] of text.matchAll(pattern)) {
      const key = phoneKey(match);
      if (!phones.has(key)) phones.set(key, match.replace(/\s+/g, " ").trim());
    }
  }
  return { emails: [...emails], phones: [...phones.values()] };
}
