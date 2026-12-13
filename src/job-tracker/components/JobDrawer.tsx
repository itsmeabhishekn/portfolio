"use client";

import { useEffect, useMemo, useState } from "react";
import { Building2, ExternalLink, Link2, Mail, ThumbsDown, X } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { AddEmail } from "@job-tracker/components/AddEmail";
import { ContactFinder } from "@job-tracker/components/ContactFinder";
import { PostContacts } from "@job-tracker/components/PostContacts";
import { ScoreChip } from "@job-tracker/components/JobCard";
import type { DraftEdit } from "@job-tracker/lib/drafts";
import { shortDate, sourceLabel, unfitReasonLabel } from "@job-tracker/lib/board";
import { STATUSES, STATUS_LABELS, type ApplicationEmail, type Job, type JobDetails, type JobStatus, type StatusChange, type WorkMatch } from "@job-tracker/lib/types";

type Props = {
  job: Job;
  today: string;
  onClose: () => void;
  onMove: (status: JobStatus) => void;
  /** Opens the "why is this not a fit" form. */
  onUnfit: () => void;
  onUpdate: (patch: Partial<Pick<Job, "status" | "notes" | "follow_up_date" | "applied_date">>) => Promise<boolean>;
  /** This job's application email, if you edited, approved or sent one. */
  email: ApplicationEmail | null;
  salary: string;
  onAddEmail: (edit: DraftEdit) => Promise<boolean>;
  /** Demo mode: supplies these instead of Supabase. */
  loadDetails?: (job: Job) => JobDetails;
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function JobDrawer({ job, today, onClose, onMove, onUnfit, onUpdate, email, salary, onAddEmail, loadDetails }: Props) {
  const supabase = useMemo(() => getSupabase(), []);
  const local = useMemo(() => loadDetails?.(job) ?? null, [loadDetails, job]);
  const [fetchedDescription, setDescription] = useState<string | null>(null);
  const [fetchedHistory, setHistory] = useState<StatusChange[]>([]);
  const [fetchedMatches, setWorkMatches] = useState<WorkMatch[]>([]);
  const description = local ? local.description : fetchedDescription;
  const history = local ? local.history : fetchedHistory;
  const workMatches = local ? local.workMatches : fetchedMatches;
  const [notes, setNotes] = useState(job.notes ?? "");
  const [saved, setSaved] = useState<"" | "saving" | "saved">("");

  // Not in the board query; fetched per job. No work matches is normal: a short
  // post, a job from before the matcher, or the table not created yet.
  useEffect(() => {
    if (!supabase || loadDetails) return;
    let alive = true;
    void Promise.all([
      supabase.from("jobs").select("description").eq("id", job.id).single(),
      supabase.from("job_status_history").select("id, from_status, to_status, changed_at").eq("job_id", job.id).order("changed_at", { ascending: false }),
      supabase.from("job_semantic_matches").select("matches").eq("job_id", job.id).maybeSingle(),
    ]).then(([desc, hist, work]) => {
      if (!alive) return;
      setDescription((desc.data?.description as string | null) ?? "");
      setHistory((hist.data ?? []) as StatusChange[]);
      setWorkMatches((work.data?.matches ?? []) as WorkMatch[]);
    });
    return () => {
      alive = false;
    };
  }, [job.id, job.status, loadDetails, supabase]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function saveNotes() {
    if ((job.notes ?? "") === notes) return;
    setSaved("saving");
    const ok = await onUpdate({ notes: notes || null });
    setSaved(ok ? "saved" : "");
  }

  const company = job.company;
  const reasons = Array.isArray(job.match_reasons) ? job.match_reasons : [];

  return (
    <div className="jt-drawer-backdrop" onClick={onClose}>
      <aside className="jt-drawer" role="dialog" aria-modal="true" aria-label={job.title} onClick={(event) => event.stopPropagation()}>
        <header className="jt-drawer-head">
          <div>
            <p className="jt-kicker">
              {sourceLabel(job.source)}
              {job.posted_date ? ` · posted ${shortDate(job.posted_date, today)}` : ""}
              {job.deadline ? ` · expires ${shortDate(job.deadline, today)}` : ""}
            </p>
            <h2>{job.title}</h2>
            <p className="jt-drawer-sub">
              {company?.name ?? "Unknown company"}
              {job.location ? ` · ${job.location}` : ""}
              {job.work_mode !== "unknown" ? ` · ${job.work_mode}` : ""}
            </p>
          </div>
          <button type="button" className="jt-icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="jt-drawer-actions">
          {job.apply_url ? (
            <a className="jt-btn" href={job.apply_url} target="_blank" rel="noreferrer">
              Apply <ExternalLink size={14} aria-hidden />
            </a>
          ) : null}
          {job.source_url && job.source_url !== job.apply_url ? (
            <a className="jt-btn jt-btn-ghost" href={job.source_url} target="_blank" rel="noreferrer">
              Original post <ExternalLink size={14} aria-hidden />
            </a>
          ) : null}
          {job.status !== "not_interested" ? (
            <button type="button" className="jt-btn jt-btn-ghost" onClick={onUnfit}>
              <ThumbsDown size={14} aria-hidden /> Not a fit
            </button>
          ) : null}
        </div>

        {job.status === "not_interested" ? (
          <section className="jt-drawer-section">
            <h3>Not a fit</h3>
            <p className="jt-chips">
              {job.unfit_reasons.map((reason) => (
                <span key={reason}>{unfitReasonLabel(reason)}</span>
              ))}
              {job.unfit_auto ? <span>Caught by a rule</span> : null}
            </p>
            {job.unfit_comment ? <p className="jt-unfit-comment">{job.unfit_comment}</p> : null}
            <div className="jt-unfit-actions">
              <button type="button" className="jt-btn jt-btn-ghost" onClick={onUnfit}>
                {job.unfit_reasons.length > 0 ? "Edit reason" : "Add a reason"}
              </button>
              <button type="button" className="jt-btn jt-btn-ghost" onClick={() => onMove("new")}>
                Move back to New
              </button>
            </div>
          </section>
        ) : null}

        <section className="jt-drawer-grid">
          <label>
            Status
            <select value={job.status} onChange={(event) => onMove(event.target.value as JobStatus)}>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Follow up on
            <input
              type="date"
              value={job.follow_up_date ?? ""}
              onChange={(event) => void onUpdate({ follow_up_date: event.target.value || null })}
            />
          </label>
          <label>
            Applied on
            <input type="date" value={job.applied_date ?? ""} onChange={(event) => void onUpdate({ applied_date: event.target.value || null })} />
          </label>
          <div className="jt-facts">
            {job.experience_range ? <span>Experience: {job.experience_range}</span> : null}
            {job.salary ? <span>Salary: {job.salary}</span> : null}
          </div>
        </section>

        <section className="jt-drawer-section">
          <h3>Notes</h3>
          <textarea
            value={notes}
            rows={4}
            placeholder="Who you spoke to, referral, what to prepare…"
            onChange={(event) => {
              setNotes(event.target.value);
              setSaved("");
            }}
            onBlur={() => void saveNotes()}
          />
          <p className="jt-meta">{saved === "saving" ? "Saving…" : saved === "saved" ? "Saved" : "Saves when you click away"}</p>
        </section>

        <section className="jt-drawer-section">
          <h3>
            Match <ScoreChip score={job.match_score} />
          </h3>
          <ul className="jt-reasons">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          {job.skills.length > 0 ? (
            <p className="jt-chips">
              {job.skills.map((skill) => (
                <span key={skill}>{skill}</span>
              ))}
            </p>
          ) : null}
        </section>

        {workMatches.length > 0 ? (
          <section className="jt-drawer-section">
            <h3>Your relevant work</h3>
            <ul className="jt-work">
              {workMatches.map((match) => (
                <li key={match.evidence}>
                  <p className="jt-work-asks">
                    <span className="jt-work-label">They ask</span>
                    {match.asks}
                  </p>
                  <p>
                    <span className="jt-work-label">{match.source}</span>
                    {match.evidence}
                  </p>
                </li>
              ))}
            </ul>
            <p className="jt-meta">Paired automatically by meaning. Some pairs are loose, so check before you use one.</p>
          </section>
        ) : null}

        <section className="jt-drawer-section jt-company">
          <h3>
            <Building2 size={16} aria-hidden /> {company?.name ?? "Company"}
          </h3>
          {company ? (
            <>
              <dl>
                {company.website ? (
                  <>
                    <dt>Website</dt>
                    <dd>
                      <a href={company.website} target="_blank" rel="noreferrer">
                        {hostOf(company.website)}
                      </a>
                    </dd>
                  </>
                ) : null}
                {company.careers_page ? (
                  <>
                    <dt>Careers</dt>
                    <dd>
                      <a href={company.careers_page} target="_blank" rel="noreferrer">
                        Careers page
                      </a>
                    </dd>
                  </>
                ) : null}
                {company.linkedin_company_url ? (
                  <>
                    <dt>LinkedIn</dt>
                    <dd>
                      <a href={company.linkedin_company_url} target="_blank" rel="noreferrer">
                        <Link2 size={13} aria-hidden /> Company page
                      </a>
                    </dd>
                  </>
                ) : null}
                {company.public_contact_email ? (
                  <>
                    <dt>Email</dt>
                    <dd>
                      <a href={`mailto:${company.public_contact_email}`}>
                        <Mail size={13} aria-hidden /> {company.public_contact_email}
                      </a>
                      {company.contact_email_source ? (
                        <span className="jt-cell-sub">
                          published on{" "}
                          <a href={company.contact_email_source} target="_blank" rel="noreferrer">
                            {hostOf(company.contact_email_source)}
                          </a>
                        </span>
                      ) : null}
                    </dd>
                  </>
                ) : null}
                {company.size ? (
                  <>
                    <dt>Size</dt>
                    <dd>{company.size}</dd>
                  </>
                ) : null}
                {company.industry ? (
                  <>
                    <dt>About</dt>
                    <dd>{company.industry}</dd>
                  </>
                ) : null}
                {company.hq_location ? (
                  <>
                    <dt>HQ</dt>
                    <dd>{company.hq_location}</dd>
                  </>
                ) : null}
              </dl>
              {!company.enriched_at ? <p className="jt-meta">Company details are filled in on the next crawl.</p> : null}
            </>
          ) : (
            <p className="jt-meta">No company record.</p>
          )}
        </section>

        <PostContacts job={job} description={description} />

        <ContactFinder job={job} />

        <AddEmail job={job} description={description} salary={salary} email={email} onAdd={onAddEmail} />

        <section className="jt-drawer-section">
          <h3>Description</h3>
          {description === null ? (
            <p className="jt-meta">Loading…</p>
          ) : description ? (
            <div className="jt-description">{description}</div>
          ) : (
            <p className="jt-meta">The source gave no description. Open the original post.</p>
          )}
        </section>

        {history.length > 0 ? (
          <section className="jt-drawer-section">
            <h3>History</h3>
            <ol className="jt-history">
              {history.map((change) => (
                <li key={change.id}>
                  {change.from_status ? `${STATUS_LABELS[change.from_status]} → ` : "Added as "}
                  {STATUS_LABELS[change.to_status]}
                  <span className="jt-cell-sub">{new Date(change.changed_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
      </aside>
    </div>
  );
}
