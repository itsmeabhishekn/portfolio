"use client";

import { useMemo } from "react";
import { Contact, Mail, Phone } from "lucide-react";
import { CopyButton } from "@job-tracker/components/CopyButton";
import { mailtoHref, outreachEmail } from "@job-tracker/lib/contacts";
import { extractContacts } from "@job-tracker/lib/extract-contacts";
import type { Job } from "@job-tracker/lib/types";

type Props = {
  job: Job;
  /** null while loading. */
  description: string | null;
};

/** Emails and phone numbers found in the job post. Always shown, even when there are none. */
export function PostContacts({ job, description }: Props) {
  const company = job.company;
  // Some boards print the address beside the description; the crawler keeps that one on the company.
  const besidePost =
    company?.public_contact_email && job.source_url && company.contact_email_source === job.source_url
      ? company.public_contact_email
      : "";
  const { emails, phones } = useMemo(() => extractContacts(`${description ?? ""}\n${besidePost}`), [description, besidePost]);
  const draft = useMemo(() => outreachEmail(job, company?.name ?? "your company"), [job, company?.name]);
  const found = emails.length + phones.length > 0;

  return (
    <section className="jt-drawer-section">
      <h3>
        <Contact size={16} aria-hidden /> Contact details in this post
      </h3>
      {emails.map((email) => (
        <p key={email} className="jt-contacts-found">
          <Mail size={14} aria-hidden />
          <a href={mailtoHref(email, draft.subject, draft.body)}>{email}</a>
          <CopyButton text={email} />
        </p>
      ))}
      {phones.map((phone) => (
        <p key={phone} className="jt-contacts-found">
          <Phone size={14} aria-hidden />
          <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a>
          <CopyButton text={phone} />
        </p>
      ))}
      {found ? null : (
        <p className="jt-meta">{description === null ? "Loading…" : "No email or phone number in this post."}</p>
      )}
    </section>
  );
}
