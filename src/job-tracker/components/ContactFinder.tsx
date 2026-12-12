"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Mail, NotebookPen, Search, UserRoundSearch } from "lucide-react";
import {
  contactSearches,
  domainOf,
  emailGuesses,
  mailtoHref,
  outreachEmail,
} from "@job-tracker/lib/contacts";
import type { Job } from "@job-tracker/lib/types";

type Props = {
  job: Job;
  /** Appends a line to the job's notes (and saves it). */
  onAddNote: (line: string) => void;
};

/**
 * "Who do I email?" for when LinkedIn messages need Premium. Opens searches for
 * published contacts, turns a name into likely work addresses, and drafts the email.
 */
export function ContactFinder({ job, onAddNote }: Props) {
  const companyName = job.company?.name ?? "";
  const [domain, setDomain] = useState(() => domainOf(job.company?.website));
  const [name, setName] = useState("");
  const [copied, setCopied] = useState("");

  const groups = useMemo(() => contactSearches(job, companyName, domain), [job, companyName, domain]);
  const guesses = useMemo(() => emailGuesses(name, domain), [name, domain]);
  const draft = useMemo(() => outreachEmail(job, companyName, name), [job, companyName, name]);
  const published = job.company?.public_contact_email ?? null;

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((current) => (current === key ? "" : current)), 1500);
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
          <button type="button" className="jt-icon-btn" onClick={() => void copy(published, "published")} aria-label="Copy address">
            {copied === "published" ? <Check size={13} /> : <Copy size={13} />}
          </button>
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

      <div className="jt-contacts-group">
        <p className="jt-contacts-title">4. Turn a name into a work address</p>
        <p className="jt-meta">
          Unverified guesses, most common first. If you found any address at this company, use the pattern it follows.
        </p>
        <div className="jt-contacts-inputs">
          <label>
            <span>Name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Priya Menon" />
          </label>
          <label>
            <span>Domain</span>
            <input
              value={domain}
              onChange={(event) => setDomain(event.target.value.trim().toLowerCase())}
              placeholder="company.com"
            />
          </label>
        </div>
        {guesses.length > 0 ? (
          <ul className="jt-guesses">
            {guesses.map((guess) => (
              <li key={guess.email}>
                <code>{guess.email}</code>
                <span className="jt-meta">{guess.pattern}</span>
                <span className="jt-guess-actions">
                  <button type="button" className="jt-icon-btn" onClick={() => void copy(guess.email, guess.email)} aria-label={`Copy ${guess.email}`}>
                    {copied === guess.email ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                  <a className="jt-icon-btn" href={mailtoHref(guess.email, draft.subject, draft.body)} aria-label={`Email ${guess.email}`}>
                    <Mail size={13} />
                  </a>
                  <button
                    type="button"
                    className="jt-icon-btn"
                    onClick={() => onAddNote(`Contact: ${name.trim()} <${guess.email}> (${guess.pattern}, unverified)`)}
                    aria-label="Save to notes"
                  >
                    <NotebookPen size={13} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : domain ? null : (
          <p className="jt-meta">Add the company&apos;s email domain to see guesses.</p>
        )}
      </div>

      <details className="jt-contacts-draft">
        <summary>Outreach email {name.trim() ? `for ${name.trim()}` : "(draft)"}</summary>
        <p className="jt-contacts-subject">
          <strong>Subject:</strong> {draft.subject}
        </p>
        <pre>{draft.body}</pre>
        <p className="jt-meta">Attach your resume before sending. Email links can&apos;t add it for you.</p>
        <button type="button" className="jt-btn jt-btn-ghost" onClick={() => void copy(`${draft.subject}\n\n${draft.body}`, "draft")}>
          {copied === "draft" ? "Copied" : "Copy email"}
        </button>
      </details>
    </section>
  );
}
