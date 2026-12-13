"use client";

import { useState } from "react";
import { MailPlus } from "lucide-react";
import { isUndecided } from "@job-tracker/lib/board";
import { outreachEmail } from "@job-tracker/lib/contacts";
import { resumeFor, type DraftEdit } from "@job-tracker/lib/drafts";
import { extractContacts } from "@job-tracker/lib/extract-contacts";
import { asksForSalary } from "@job-tracker/lib/salary";
import type { ApplicationEmail, Job } from "@job-tracker/lib/types";

const STATE: Record<ApplicationEmail["status"], string> = {
  draft: "A draft is in Ready to send, to",
  skipped: "You skipped emailing",
  queued: "Approved and waiting to go to",
  sending: "Being sent to",
  sent: "Sent to",
  failed: "Not sent to",
};

type Props = {
  job: Job;
  description: string | null;
  /** From salaryLine(); used only if the post or the pasted text asks for it. */
  salary: string;
  email: ApplicationEmail | null;
  onAdd: (edit: DraftEdit) => Promise<boolean>;
};

/** For an address you found yourself: paste it, or the whole LinkedIn post it is in. */
export function AddEmail({ job, description, salary, email, onAdd }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const found = extractContacts(text).emails;

  async function add(to: string) {
    const resume = resumeFor(job);
    const asked = asksForSalary(`${description ?? ""}\n${text}`);
    setBusy(true);
    const ok = await onAdd({
      to,
      source: null,
      resume,
      ...outreachEmail(job, job.company?.name ?? "your company", resume, asked ? salary : ""),
    });
    setBusy(false);
    if (ok) setText("");
  }

  const locked = email?.status === "queued" || email?.status === "sending" || email?.status === "sent";

  return (
    <section className="jt-drawer-section">
      <h3>
        <MailPlus size={16} aria-hidden /> Application email
      </h3>
      {email ? (
        <p className="jt-meta">
          {STATE[email.status]} {email.to_email}
          {email.error ? `. ${email.error}` : ""}
        </p>
      ) : null}
      {!locked && isUndecided(job) ? (
        <>
          <label className="jt-add-email">
            Found an address? Paste it, or the whole LinkedIn post
            <textarea rows={2} value={text} onChange={(event) => setText(event.target.value)} />
          </label>
          {found.map((to) => (
            <button key={to} type="button" className="jt-btn jt-btn-ghost" disabled={busy} onClick={() => void add(to)}>
              Draft an email to {to}
            </button>
          ))}
          {text.trim() && found.length === 0 ? <p className="jt-meta">No email address in that text.</p> : null}
        </>
      ) : null}
    </section>
  );
}
