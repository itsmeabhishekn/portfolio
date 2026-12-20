import * as cheerio from "cheerio";
import { fitsProfileLocation } from "../core/relevance.ts";
import { isFresh, toDay } from "../parse/dates.ts";
import { parseExperience } from "../parse/experience.ts";
import { describeError } from "../errors.ts";
import type { CrawlContext, RawJob, SourceAdapter, WorkMode } from "../types.ts";

// Seek job alert and recommendation emails, read from your own Gmail.
//
// Seek forbids automated access to its site (robots.txt and a bot wall), so
// this never opens seek.com.au: it only reads the emails Seek sends you. Each
// job is what the email shows (title, company, location, pay, a few bullet
// points) with the email's link to the ad.
//
// Needs a Gmail sign-in with read access for the account that gets the alerts
// (scripts/gmail-read-auth.mjs): SEEK_GMAIL_CLIENT_ID, SEEK_GMAIL_CLIENT_SECRET
// and SEEK_GMAIL_REFRESH_TOKEN. It searches only for mail from Seek and opens
// nothing else. Without the secrets the source is skipped.
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const MAX_EMAILS = 40;

/** "Sydney NSW", "Macquarie Park, Sydney NSW (Hybrid)", "Newcastle, Maitland & Hunter NSW". */
const PLACE_LINE = /^(?:[A-Za-z][\w .,'&-]*\s)?(?:NSW|VIC|QLD|WA|SA|TAS|ACT|NT)(?:\s*\((Remote|Hybrid|On-site|Onsite)\))?$/;
/** Lines that are never a job title or company. */
const NOISE = /^(logo|recently posted|profile salary match|new to you|featured|view more jobs|be an early applicant|quick apply)$/i;

export type SeekCard = {
  title: string;
  company: string;
  location: string;
  workMode?: WorkMode;
  salary?: string;
  bullets: string[];
  link?: string;
};

const MARK = /\u0001(\d+)\u0002/g;
/** Start of a link (\u0001 index \u0002) or its end (\u0003). */
const TOKEN = /\u0001(\d+)\u0002|\u0003/g;

/**
 * The email's HTML as lines of text, one per block. A line that is the text of
 * a link carries that link: by position, since two jobs can share a title.
 * anchorOf says which link a line sits inside, if any: a card whose title,
 * company and place share one link is one card, and nothing outside it is.
 */
function linesOf(html: string): { lines: string[]; linkOf: (string | undefined)[]; anchorOf: (number | undefined)[] } {
  const $ = cheerio.load(html);
  $("style, script, head, img").remove();
  const hrefs: string[] = [];
  $("a[href]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    if (!/^https?:/i.test(href)) return;
    $(a).prepend(`\u0001${hrefs.length}\u0002`);
    $(a).append("\u0003");
    hrefs.push(href);
  });
  $("br").replaceWith("\n");
  $("p, div, td, tr, li, h1, h2, h3, h4, table, span, a").each((_, el) => {
    $(el).append("\n");
  });
  const lines: string[] = [];
  const linkOf: (string | undefined)[] = [];
  const anchorOf: (number | undefined)[] = [];
  let pending: string | undefined;
  let open: number | undefined;
  for (const raw of $("body").text().split("\n")) {
    const marks = [...raw.matchAll(MARK)];
    // The link this line's text sits in: the one open where its text starts.
    let inside: number | undefined;
    let seen = false;
    let at = 0;
    for (const token of raw.matchAll(TOKEN)) {
      if (!seen && raw.slice(at, token.index).trim()) {
        inside = open;
        seen = true;
      }
      open = token[1] === undefined ? undefined : Number(token[1]);
      at = token.index + token[0].length;
    }
    if (!seen) inside = open;
    const text = raw.replace(TOKEN, "").replace(/\s+/g, " ").trim();
    if (marks.length > 0) pending = hrefs[Number(marks[marks.length - 1][1])];
    // A link whose text starts on a later line (a block inside the link) still belongs to it.
    if (!text) continue;
    if (text === lines[lines.length - 1]) continue;
    lines.push(text);
    linkOf.push(pending);
    anchorOf.push(inside);
    pending = undefined;
  }
  return { lines, linkOf, anchorOf };
}

/** A link straight to the ad when the email hides it inside a tracking link. */
function adLink(href: string | undefined): string | undefined {
  if (!href) return undefined;
  let url = href;
  for (let i = 0; i < 3; i += 1) {
    const direct = url.match(/https?:\/\/(?:www\.)?seek\.com\.au\/job\/(\d+)/i);
    if (direct) return `https://www.seek.com.au/job/${direct[1]}`;
    try {
      const decoded = decodeURIComponent(url);
      if (decoded === url) break;
      url = decoded;
    } catch {
      break;
    }
  }
  return href;
}

/**
 * Where the job cards stop: Seek's salary insight box ("Ask SEEK", which
 * quotes what you should earn, not what the job pays) and the footer.
 */
const NOT_A_CARD =
  /^(ask seek|beta|how much should i be earning\??|get more insights|see all jobs|view all jobs|manage (?:your )?(?:saved searches|alerts)|unsubscribe)$|^(given your background|based on salary ranges|you'?re receiving this|this email was sent|these recommendations are based|©)/i;

const isPay = (line: string) => /\$\s?\d|per (?:hour|annum|year|day)|\+\s*super\b|^base\b.*\bsuper\b/i.test(line);

/** The job cards in one Seek email. Exported for tests. */
export function parseSeekEmail(html: string): SeekCard[] {
  const { lines, linkOf, anchorOf } = linesOf(html);
  const cards: SeekCard[] = [];
  const used = new Set<number>();
  for (let i = 2; i < lines.length; i += 1) {
    const place = lines[i].match(PLACE_LINE);
    if (!place) continue;
    // Walk back over "logo" and the like to the company, then the title.
    let c = i - 1;
    while (c >= 0 && NOISE.test(lines[c])) c -= 1;
    let t = c - 1;
    while (t >= 0 && NOISE.test(lines[t])) t -= 1;
    if (t < 0 || used.has(t) || used.has(c)) continue;
    const title = lines[t];
    const company = lines[c];
    if (PLACE_LINE.test(title) || PLACE_LINE.test(company) || isPay(title) || isPay(company)) continue;
    if (NOT_A_CARD.test(title) || NOT_A_CARD.test(company)) continue;
    // A card that is one link: its details are the rest of that link.
    const card = anchorOf[t] !== undefined && anchorOf[t] === anchorOf[i] ? anchorOf[i] : undefined;

    let salary: string | undefined;
    const bullets: string[] = [];
    for (let j = i + 1; j < lines.length && j <= i + 6; j += 1) {
      const line = lines[j];
      if (card !== undefined && anchorOf[j] !== card) break;
      if (PLACE_LINE.test(line) || NOISE.test(line) || NOT_A_CARD.test(line)) break;
      // The next card's title and company come before its place line.
      if (lines[j + 1] !== undefined && PLACE_LINE.test(lines[j + 1])) break;
      if (lines[j + 2] !== undefined && PLACE_LINE.test(lines[j + 2]) && !isPay(line)) break;
      if (!salary && isPay(line)) salary = line;
      else bullets.push(line);
    }
    used.add(t).add(c).add(i);
    const mode = place[1]?.toLowerCase();
    cards.push({
      title,
      company,
      location: lines[i].replace(/\s*\([^)]*\)$/, ""),
      workMode: mode === "remote" ? "remote" : mode === "hybrid" ? "hybrid" : mode ? "onsite" : undefined,
      salary,
      bullets,
      link: adLink(linkOf[t]),
    });
  }
  return cards;
}

export function toRawJob(card: SeekCard, receivedDay: string): RawJob {
  const description = card.bullets.join("\n");
  const exp = parseExperience(card.title, description);
  // Without a link the board still opens a Seek search for the job.
  const search = `https://www.seek.com.au/jobs?keywords=${encodeURIComponent(`${card.title} ${card.company}`)}`;
  return {
    source: "seek-alerts",
    sourceUrl: card.link ?? search,
    applyUrl: card.link ?? search,
    title: card.title,
    company: card.company === "Private Advertiser" ? "Private advertiser (Seek)" : card.company,
    location: `${card.location}, Australia`,
    workMode: card.workMode,
    experienceText: exp.text,
    expMin: exp.min,
    expMax: exp.max,
    salary: card.salary,
    postedDate: receivedDay,
    description,
    // An email shows a few bullet points at most, never the ad.
    titleOnly: true,
  };
}

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };

function htmlOf(part: Part | undefined): string | undefined {
  if (!part) return undefined;
  if (part.mimeType === "text/html" && part.body?.data) return Buffer.from(part.body.data, "base64url").toString("utf8");
  for (const child of part.parts ?? []) {
    const html = htmlOf(child);
    if (html) return html;
  }
  return undefined;
}

async function accessToken(): Promise<string | undefined> {
  const id = process.env.SEEK_GMAIL_CLIENT_ID;
  const secret = process.env.SEEK_GMAIL_CLIENT_SECRET;
  const refresh = process.env.SEEK_GMAIL_REFRESH_TOKEN;
  if (!id || !secret || !refresh) return undefined;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string };
  // Only Google's error code goes in the log, never the token.
  if (!body.access_token) {
    const hint = body.error === "invalid_grant" ? " (the Gmail sign-in expired or was removed: run scripts/gmail-read-auth.mjs again)" : "";
    throw new Error(`Gmail sign-in failed: ${body.error ?? `HTTP ${res.status}`}${hint}`);
  }
  return body.access_token;
}

export const seekAlerts: SourceAdapter = {
  id: "seek-alerts",
  label: "Seek job alert emails",
  async fetchJobs(ctx: CrawlContext) {
    const token = await accessToken();
    if (!token) {
      ctx.warn("skipped: SEEK_GMAIL_CLIENT_ID, SEEK_GMAIL_CLIENT_SECRET and SEEK_GMAIL_REFRESH_TOKEN are not set");
      return [];
    }
    const headers = { Authorization: `Bearer ${token}` };
    const days = Math.max(1, Math.round((Date.parse(ctx.today) - Date.parse(ctx.since)) / 86_400_000) + 1);
    // Only Seek's own senders; nothing else in the mailbox is opened.
    const q = `{from:s.seek.com.au from:seek.com.au} newer_than:${days}d`;
    const list = await fetch(`${GMAIL}/messages?${new URLSearchParams({ q, maxResults: String(MAX_EMAILS) })}`, { headers, signal: AbortSignal.timeout(30_000) });
    if (!list.ok) throw new Error(`Gmail search failed: HTTP ${list.status}`);
    const ids = ((await list.json()) as { messages?: { id: string }[] }).messages ?? [];
    ctx.log(`${ids.length} Seek emails in the last ${days} days`);

    const found = new Map<string, RawJob>();
    for (const { id } of ids) {
      if (Date.now() > ctx.stopAt) break;
      try {
        const res = await fetch(`${GMAIL}/messages/${id}?format=full`, { headers, signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const message = (await res.json()) as { internalDate?: string; payload?: Part };
        const html = htmlOf(message.payload);
        if (!html) continue;
        const day = toDay(Number(message.internalDate ?? Date.now())) ?? ctx.today;
        for (const card of parseSeekEmail(html)) {
          const job = toRawJob(card, day);
          const key = `${job.title}|${job.company}|${job.location}`.toLowerCase();
          if (!found.has(key)) found.set(key, job);
        }
      } catch (error) {
        ctx.warn(`email ${id}: ${describeError(error)}`);
      }
    }
    // Jobs are titleOnly, so the pipeline keeps engineering titles and lets
    // the score rank them.
    return [...found.values()].filter(
      (job) => isFresh(job, ctx.since, ctx.today) && fitsProfileLocation(job.location, job.workMode, ctx.profile),
    );
  },
};
