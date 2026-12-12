"use client";

import { useMemo, useState } from "react";
import { Mail, Search, UserRoundSearch } from "lucide-react";
import { CopyButton } from "@job-tracker/components/CopyButton";
import { contactSearches, domainOf, mailtoHref, outreachEmail } from "@job-tracker/lib/contacts";
import type { Job } from "@job-tracker/lib/types";

/**
 * "Who do I email?" for when LinkedIn messages need Premium. Opens searches for
 * published contacts and drafts the email.
 */
export function ContactFinder({ job }: { job: Job }) {
  const companyName = job.company?.name ?? "";
  const domain = domainOf(job.company?.website);
  const [copied, setCopied] = useState(false);

  const groups = useMemo(() => contactSearches(companyName, domain), [companyName, domain]);
  const draft = useMemo(() => outreachEmail(job, companyName), [job, companyName]);
  // An address from this very post is already listed under "Contact details in this post".
  const fromPost = Boolean(job.source_url) && job.company?.contact_email_source === job.source_url;
  const published = fromPost ? null : (job.company?.public_contact_email ?? null);

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked (http, permissions); the text is still visible to select.
    }
  }

  if (!companyName) return null;

  return (
    <section className="jt-drawer-section jt-contacts">
      <h3>
        <UserRoundSearch size={16} aria-hidden /> Find people to contact
      </h3>
      <p className="jt-meta">
        LinkedIn messages need Premium; email doesn&apos;t. Each link opens a search in a new tab. Nothing is scraped.
      </p>

      {published ? (
        <p className="jt-contacts-found">
          <Mail size={14} aria-hidden /> Published by the company:{" "}
          <a href={mailtoHref(published, draft.subject, draft.body)}>{published}</a>
          <CopyButton text={published} />
        </p>
      ) : null}

      {groups.map((group) => (
        <div key={group.title} className="jt-contacts-group">
          <p className="jt-contacts-title">{group.title}</p>
          <p className="jt-meta">{group.why}</p>
          <ul>
            {group.links.map((link) => (
              <li key={link.url}>
                <a href={link.url} target="_blank" rel="noreferrer">
                  <Search size={13} aria-hidden /> {link.label}
                </a>
                <span className="jt-meta">{link.hint}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <details className="jt-contacts-draft">
        <summary>Outreach email (draft)</summary>
        <p className="jt-contacts-subject">
          <strong>Subject:</strong> {draft.subject}
        </p>
        <pre>{draft.body}</pre>
        <p className="jt-meta">Attach your resume before sending. Email links can&apos;t add it for you.</p>
        <button type="button" className="jt-btn jt-btn-ghost" onClick={() => void copyDraft()}>
          {copied ? "Copied" : "Copy email"}
        </button>
      </details>
    </section>
  );
}
