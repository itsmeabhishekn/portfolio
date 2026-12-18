import { isClosed, isUndecided } from "@job-tracker/lib/board";
import { outreachEmail } from "@job-tracker/lib/contacts";
import { extractContacts } from "@job-tracker/lib/extract-contacts";
import { isInAustralia } from "@job-tracker/lib/australia";
import { asksForSalary, hasSalaryLine } from "@job-tracker/lib/salary";
import type { ApplicationEmail, Job, Resume } from "@job-tracker/lib/types";

/**
 * "Ready to send": one draft per job that has a published address. Drafts are
 * worked out from the board each time; a row in application_emails exists only
 * once you edit, skip or approve one.
 */

/** Same numbers as supabase/functions/send-applications/rules.ts, which enforces them. */
export const DAILY_LIMIT = 10;
const SAME_ADDRESS_DAYS = 7;

export type Draft = DraftEdit & {
  job: Job;
  /** The draft as first written, to go back to after edits. */
  original: DraftEdit;
  /** Read these before you send. A draft with any starts unticked. */
  warnings: string[];
  /** Lower-ranked jobs this one email stands in for (same address or company). */
  others: Job[];
};

export type DraftEdit = {
  to: string;
  /** Where the address was published; null if you typed it in. */
  source: string | null;
  subject: string;
  body: string;
  resume: Resume;
};

const ADDRESS = /^[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}$/i;
/** Inboxes that do not take applications. */
const WRONG_INBOX = /^(no-?reply|do-?not-?reply|privacy|legal|compliance|security|abuse|support|press|media|sales|billing|grievance\w*|accommodation\w*|accessibility)@/i;
const FRONT_DESK = /^(info|contact|contactus|hello|connect|enquir(y|ies)|inquir(y|ies)|office|mail|reach)@/i;
/** "comwhatsapp": the post had no space after the address. A few real endings match too; it is only a warning. */
const GLUED_ENDING = /\.(com[a-z]+|[a-z]{7,})$/i;

/** Letters to add, drop or change to turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

/** "mcfadyn.com" for McFadyen: nearly the company's name, so probably a typo that would bounce. */
function looksMisspelt(address: string, companyName: string): boolean {
  const domain = address.split("@")[1]?.split(".")[0].toLowerCase() ?? "";
  const words = companyName.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 5);
  return !words.some((word) => domain.includes(word)) && words.some((word) => distance(domain, word) <= 2);
}

export const isAddress = (text: string) => ADDRESS.test(text.trim());

export function resumeFor(job: Pick<Job, "title" | "skills">): Resume {
  if (/full[\s-]*stack|\bme[ar]n\b|front[\s-]*end|\breact|angular|next\.?js|\bui\b/i.test(job.title)) return "full_stack";
  if (/back[\s-]*end|node|nest|\bapi\b|microservice/i.test(job.title)) return "backend";
  return job.skills.some((skill) => /^(react|angular|next)/i.test(skill)) ? "full_stack" : "backend";
}

/** Things a post asks an applicant to write. The draft does not answer them. */
const ASKS: [RegExp, string][] = [
  [/subject\s*(line|:|as|should)|mention .{0,40}\bsubject\b/i, "The post asks for a specific subject line."],
  [/portfolio|links? to (your |previous)/i, "The post asks for a portfolio or links to past work."],
];

const OWN_FORM = new Set(["greenhouse", "lever", "ashby"]);

type Found = { to: string; source: string | null; warnings: string[] };

function addressFor(job: Job, description: string): Found | null {
  const company = job.company;
  const emails = extractContacts(description).emails.filter((email) => !WRONG_INBOX.test(email));
  if (emails.length > 0) {
    const several = emails.length > 1 ? [`The post lists ${emails.length} addresses: ${emails.join(", ")}. Check this is the right one.`] : [];
    return { to: emails[0], source: job.source_url, warnings: several };
  }
  const email = company?.public_contact_email;
  if (!email || WRONG_INBOX.test(email)) return null;
  const warnings: string[] = [];
  if (FRONT_DESK.test(email) && company.contact_email_source !== job.source_url) {
    warnings.push("This is the company's general inbox, not a hiring address.");
  }
  if (OWN_FORM.has(job.source)) warnings.push("This company takes applications through its own form. Apply there first.");
  return { to: email, source: company.contact_email_source, warnings };
}

export function buildDrafts(
  jobs: Job[],
  descriptions: Map<string, string>,
  saved: ApplicationEmail[],
  { minScore, today, now, salary }: { minScore: number; today: string; now: number; /** From salaryLine(). */ salary: string },
): Draft[] {
  const savedByJob = new Map(saved.flatMap((row) => (row.job_id ? [[row.job_id, row] as const] : [])));
  const weekAgo = now - SAME_ADDRESS_DAYS * 86_400_000;
  const companyByJob = new Map(jobs.map((job) => [job.id, job.company_id]));

  // Addresses and companies that already have an email on its way or just sent.
  const busy = new Set<string>();
  for (const row of saved) {
    if (row.status === "queued" || row.status === "sending" || (row.status === "sent" && Date.parse(row.sent_at ?? "") > weekAgo)) {
      busy.add(row.to_email.toLowerCase());
      const companyId = row.job_id ? companyByJob.get(row.job_id) : null;
      if (companyId) busy.add(companyId);
    }
  }

  const open = jobs
    .filter((job) => isUndecided(job) && !isClosed(job, today))
    .filter((job) => {
      const row = savedByJob.get(job.id);
      return row ? row.status === "draft" : job.match_score >= minScore;
    })
    // Ones you edited or shortlisted first, then the best match.
    .sort(
      (a, b) =>
        Number(savedByJob.has(b.id)) - Number(savedByJob.has(a.id)) ||
        Number(b.status === "shortlisted") - Number(a.status === "shortlisted") ||
        b.match_score - a.match_score,
    );

  const drafts: Draft[] = [];
  const taken = new Map<string, Draft>();
  for (const job of open) {
    const row = savedByJob.get(job.id);
    const description = descriptions.get(job.id) ?? "";
    const published = addressFor(job, description);
    const sameAddress = published?.to.toLowerCase() === row?.to_email.toLowerCase();
    const found: Found | null = row ? { to: row.to_email, source: row.email_source, warnings: [] } : published;
    if (!found) continue;
    const keys = [found.to.toLowerCase(), ...(job.company_id ? [job.company_id] : [])];
    const alreadyMailed = keys.some((key) => busy.has(key));
    // Hidden until the week is over, unless you made this draft yourself.
    if (alreadyMailed && !row) continue;
    const first = keys.map((key) => taken.get(key)).find(Boolean);
    if (first) {
      first.others.push(job);
      continue;
    }

    const resume = resumeFor(job);
    const warnings = [...found.warnings];
    if (alreadyMailed) warnings.push("This company already has an email from you this week. The same address is not used twice in 7 days.");
    if (GLUED_ENDING.test(found.to)) warnings.unshift("The address looks joined to the next word. Fix it before sending.");
    if (looksMisspelt(found.to, job.company?.name ?? "")) {
      warnings.push("The address is spelled differently from the company name. Check it on their website: a wrong address bounces.");
    }
    if (!row) warnings.push(...ASKS.filter(([pattern]) => pattern.test(description)).map(([, text]) => text));
    const askedSalary = asksForSalary(description);
    const original: DraftEdit = {
      to: published?.to ?? found.to,
      source: published ? published.source : found.source,
      ...outreachEmail(job, job.company?.name ?? "your company", resume, askedSalary ? salary : ""),
      resume,
    };
    const { subject, body } = row ?? original;
    if (row && published && !sameAddress) warnings.push(`The published address is ${published.to}. This draft goes to a different one.`);
    if (hasSalaryLine(body)) warnings.push("This email states your salary, because the post asks for it. Check the numbers.");
    else if (askedSalary && !row && isInAustralia(job.location)) {
      warnings.push("The post asks about salary. Your saved numbers are in LPA, so add an AUD figure by hand if you want to.");
    } else if (askedSalary && !row) warnings.push("The post asks about salary. Fill in your salary above, or leave it out.");
    const draft: Draft = {
      job,
      to: found.to,
      source: found.source,
      subject,
      body,
      resume: row?.resume ?? resume,
      original,
      warnings,
      others: [],
    };
    drafts.push(draft);
    for (const key of keys) taken.set(key, draft);
  }
  return drafts.sort((a, b) => b.job.match_score - a.job.match_score);
}
