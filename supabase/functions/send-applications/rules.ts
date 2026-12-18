// When the next application email may go out, and what it looks like on the
// wire. No I/O here, so rules.test.ts can run it with plain Node.

export const DAILY_LIMIT = 10;
export const MIN_GAP_MINUTES = 10;
export const MAX_GAP_MINUTES = 20;
export const SAME_ADDRESS_DAYS = 7;
/** A send that never reported back. It may have gone out, so it is never retried. */
export const STUCK_MINUTES = 10;

/**
 * Each email goes out in office hours where the job is: Sydney time for jobs in
 * Australia, India time for the rest. Weekdays, 09:30 to 18:00 local time.
 */
export type Region = "india" | "australia";
export const REGIONS: Record<Region, { timeZone: string; label: string }> = {
  india: { timeZone: "Asia/Kolkata", label: "India" },
  // Daylight saving (AEDT/AEST) comes from the time zone database.
  australia: { timeZone: "Australia/Sydney", label: "Sydney" },
};
const OPENS_AT = 9 * 60 + 30;
const CLOSES_AT = 18 * 60;

// Mirrors src/job-tracker/lib/australia.ts, which gives these jobs their glow.
const AU_WORDS =
  /\b(australia|australian|new south wales|nsw|sydney|melbourne|brisbane|canberra|adelaide|hobart|gold coast|parramatta|macquarie park|north ryde|chatswood|barangaroo|gosford|central coast|lake macquarie|maitland|hunter valley)\b/i;
const AU_CODES = /\b(AU|AUS|ANZ)\b/;
const NOT_NSW = /\b(upon|under|uk|united kingdom|england|tyne|ireland|south africa)\b/i;

/** Where the job is, from its location. No location means India. */
export function regionOf(location: string | null | undefined): Region {
  if (!location) return "india";
  const australia =
    AU_WORDS.test(location) || AU_CODES.test(location) || (/\bnewcastle\b/i.test(location) && !NOT_NSW.test(location));
  return australia ? "australia" : "india";
}

const clocks = new Map<string, Intl.DateTimeFormat>();

/** The date, weekday (1 = Monday) and minutes past midnight in a region. */
export function localTime(at: Date, region: Region): { date: string; weekday: number; minutes: number } {
  const { timeZone } = REGIONS[region];
  let clock = clocks.get(timeZone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    clocks.set(timeZone, clock);
  }
  const part = Object.fromEntries(clock.formatToParts(at).map(({ type, value }) => [type, value]));
  return {
    date: `${part.year}-${part.month}-${part.day}`,
    weekday: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(part.weekday) + 1,
    minutes: Number(part.hour) * 60 + Number(part.minute),
  };
}

/** Monday to Friday, 09:30 to 18:00, local time in the region. */
export function isOfficeTime(at: Date, region: Region = "india"): boolean {
  const { weekday, minutes } = localTime(at, region);
  return weekday >= 1 && weekday <= 5 && minutes >= OPENS_AT && minutes < CLOSES_AT;
}

/** 10 to 20 minutes, picked from the last email's id so every check agrees. */
export function gapMinutes(lastId: string): number {
  let hash = 0;
  for (const char of lastId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return MIN_GAP_MINUTES + (hash % (MAX_GAP_MINUTES - MIN_GAP_MINUTES + 1));
}

export type Attempt = { id: string; at: string; region: Region };

/**
 * Why an email for `region` may not be sent now, or null. `lastAttempts`:
 * newest first, failures included, both regions. The gap is shared: one Gmail
 * account sends them all. The daily limit counts per region, per local day.
 */
export function holdReason(now: Date, region: Region, lastAttempts: Attempt[]): string | null {
  const label = REGIONS[region].label;
  if (!isOfficeTime(now, region)) return `outside office hours (${label})`;
  const today = localTime(now, region).date;
  const sentToday = lastAttempts.filter((a) => a.region === region && localTime(new Date(a.at), region).date === today);
  if (sentToday.length >= DAILY_LIMIT) return `daily limit reached (${label})`;
  const last = lastAttempts[0];
  if (last && now.getTime() - Date.parse(last.at) < gapMinutes(last.id) * 60_000) return "waiting between emails";
  return null;
}

const ADDRESS = /^[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}$/i;

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const base64Text = (text: string) => base64(new TextEncoder().encode(text));
const lines76 = (text: string) => text.replace(/.{76}/g, "$&\r\n");

/** RFC 2047. Split by character so no encoded word is cut inside one. */
function encodeHeader(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  const words: string[] = [];
  let current = "";
  for (const char of text) {
    if (new TextEncoder().encode(current + char).length > 45) {
      words.push(current);
      current = "";
    }
    current += char;
  }
  return [...words, current].map((word) => `=?UTF-8?B?${base64Text(word)}?=`).join("\r\n ");
}

export type Mail = {
  fromName: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  attachment: { name: string; bytes: Uint8Array };
};

/** The message in the base64url form that Gmail's messages.send takes. */
export function rawMessage(mail: Mail): string {
  if (!ADDRESS.test(mail.to)) throw new Error(`Not a valid address: ${mail.to}`);
  if (/[\r\n]/.test(mail.subject)) throw new Error("The subject must be one line.");
  const boundary = `jt-${crypto.randomUUID()}`;
  const mime = [
    `From: ${encodeHeader(mail.fromName)} <${mail.from}>`,
    `To: ${mail.to}`,
    `Subject: ${encodeHeader(mail.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    lines76(base64Text(mail.body.replace(/\r?\n/g, "\r\n"))),
    `--${boundary}`,
    `Content-Type: application/pdf; name="${mail.attachment.name}"`,
    `Content-Disposition: attachment; filename="${mail.attachment.name}"`,
    "Content-Transfer-Encoding: base64",
    "",
    lines76(base64(mail.attachment.bytes)),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return base64Text(mime).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
