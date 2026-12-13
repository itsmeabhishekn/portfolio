// When the next application email may go out, and what it looks like on the
// wire. No I/O here, so rules.test.ts can run it with plain Node.

export const DAILY_LIMIT = 10;
export const MIN_GAP_MINUTES = 10;
export const MAX_GAP_MINUTES = 20;
export const SAME_ADDRESS_DAYS = 7;
/** A send that never reported back. It may have gone out, so it is never retried. */
export const STUCK_MINUTES = 10;

const IST_OFFSET_MS = 5.5 * 3_600_000;
const OPENS_AT = 9 * 60 + 30;
const CLOSES_AT = 18 * 60;

/** The clock in India, readable through the getUTC* methods. */
const inIndia = (at: Date) => new Date(at.getTime() + IST_OFFSET_MS);

/** Midnight in India, as a real instant. */
export function startOfIstDay(at: Date): Date {
  const local = inIndia(at);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - IST_OFFSET_MS);
}

/** Monday to Friday, 09:30 to 18:00 IST. */
export function isOfficeTime(at: Date): boolean {
  const local = inIndia(at);
  const day = local.getUTCDay();
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  return day >= 1 && day <= 5 && minutes >= OPENS_AT && minutes < CLOSES_AT;
}

/** 10 to 20 minutes, picked from the last email's id so every check agrees. */
export function gapMinutes(lastId: string): number {
  let hash = 0;
  for (const char of lastId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return MIN_GAP_MINUTES + (hash % (MAX_GAP_MINUTES - MIN_GAP_MINUTES + 1));
}

/** Why nothing may be sent now, or null. `lastAttempts`: newest first, failures included. */
export function holdReason(now: Date, lastAttempts: { id: string; at: string }[]): string | null {
  if (!isOfficeTime(now)) return "outside office hours";
  const today = startOfIstDay(now).getTime();
  if (lastAttempts.filter(({ at }) => Date.parse(at) >= today).length >= DAILY_LIMIT) return "daily limit reached";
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
