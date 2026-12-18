"use client";

import { useState } from "react";
import { AlertTriangle, Pause, Play, Send } from "lucide-react";
import { DAILY_LIMIT, isAddress, type Draft, type DraftEdit } from "@job-tracker/lib/drafts";
import { SalaryForm, type Pay } from "@job-tracker/components/SalaryForm";
import { isInAustralia } from "@job-tracker/lib/australia";
import { RESUMES, type ApplicationEmail, type Job, type Resume } from "@job-tracker/lib/types";

type Props = {
  drafts: Draft[];
  emails: ApplicationEmail[];
  jobs: Job[];
  /** The emails could not be loaded, usually because the migration is missing. */
  loadError: string;
  sending: boolean;
  search: string;
  pay: Pay;
  onSavePay: (pay: Pay) => Promise<boolean>;
  onSending: (on: boolean) => void;
  onSave: (rows: (DraftEdit & { jobId: string })[], status: "draft" | "skipped" | "queued") => Promise<boolean>;
  onTest: (edit: DraftEdit) => Promise<void>;
  onOpen: (jobId: string) => void;
};

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Review drafts, approve them, and watch them go out. */
export function ReadyToSend({ drafts, emails, jobs, loadError, sending, search, pay, onSavePay, onSending, onSave, onTest, onOpen }: Props) {
  /** Changes not saved yet, by job id. */
  const [edits, setEdits] = useState<Record<string, Partial<DraftEdit>>>({});
  /** Ticks you changed; otherwise a draft without warnings starts ticked. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const current = (draft: Draft): DraftEdit => ({
    to: draft.to,
    source: draft.source,
    subject: draft.subject,
    body: draft.body,
    resume: draft.resume,
    ...edits[draft.job.id],
  });
  const problem = ({ to, subject, body }: DraftEdit) =>
    !isAddress(to) ? "Enter one valid email address." : !subject.trim() ? "Add a subject." : !body.trim() ? "Write something in the email." : "";

  const jobById = new Map(jobs.map((job) => [job.id, job]));
  const jobOf = (row: ApplicationEmail) => (row.job_id ? jobById.get(row.job_id) : undefined);
  const needle = search.trim().toLowerCase();
  const matches = (job: Job | undefined, to: string) =>
    !needle || `${job?.title ?? ""} ${job?.company?.name ?? ""} ${to}`.toLowerCase().includes(needle);

  const shown = drafts.filter((draft) => matches(draft.job, draft.to));
  const chosen = shown.filter((draft) => ticks[draft.job.id] ?? draft.warnings.length === 0);
  const sendable = chosen.filter((draft) => !problem(current(draft)));

  const listed = emails.filter((row) => matches(jobOf(row), row.to_email));
  const queued = listed
    .filter((row) => row.status === "queued" || row.status === "sending")
    .sort((a, b) => (a.queued_at ?? "").localeCompare(b.queued_at ?? ""));
  const failed = listed.filter((row) => row.status === "failed");
  const sent = listed.filter((row) => row.status === "sent").sort((a, b) => (b.sent_at ?? "").localeCompare(a.sent_at ?? ""));
  const skipped = listed.filter((row) => row.status === "skipped" && jobOf(row));

  const change = (draft: Draft, patch: Partial<DraftEdit>) =>
    setEdits((all) => ({ ...all, [draft.job.id]: { ...all[draft.job.id], ...patch } }));

  async function save(draft: Draft, status: "draft" | "skipped") {
    const edit = current(draft);
    if (status === "draft" && (!edits[draft.job.id] || problem(edit))) return;
    await onSave([{ ...(problem(edit) ? draft : edit), jobId: draft.job.id }], status);
  }

  /** Throw away your changes and go back to the draft as first written. */
  async function reset(draft: Draft) {
    await onSave([{ ...draft.original, jobId: draft.job.id }], "draft");
    setEdits((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== draft.job.id)));
  }

  const isEdited = (draft: Draft) => {
    const edit = current(draft);
    return (["to", "subject", "body", "resume"] as const).some((key) => edit[key].trim() !== draft.original[key].trim());
  };

  async function sendChosen() {
    setBusy(true);
    await onSave(sendable.map((draft) => ({ ...current(draft), jobId: draft.job.id })), "queued");
    setBusy(false);
  }

  async function test(draft: Draft) {
    setBusy(true);
    await onTest(current(draft));
    setBusy(false);
  }

  const moveTo = (row: ApplicationEmail, status: "draft") =>
    void onSave(
      [{ jobId: row.job_id!, to: row.to_email, source: row.email_source, subject: row.subject, body: row.body, resume: row.resume }],
      status,
    );

  const row = (email: ApplicationEmail, detail: string, action?: { label: string; run: () => void }) => {
    const job = jobOf(email);
    return (
      <li key={email.id}>
        <div className="jt-unfit-job">
          {job ? (
            <button type="button" className="jt-row-open" onClick={() => onOpen(job.id)}>
              {job.title}
            </button>
          ) : (
            <strong>{email.subject}</strong>
          )}
          <span className="jt-meta">{[job?.company?.name, email.to_email, detail].filter(Boolean).join(" · ")}</span>
          {email.error ? <p className="jt-mail-warning">{email.error}</p> : null}
        </div>
        {action && job ? (
          <button type="button" className="jt-btn jt-btn-ghost" onClick={action.run}>
            {action.label}
          </button>
        ) : null}
      </li>
    );
  };

  if (loadError) {
    return (
      <p className="jt-empty-inline">
        Application emails are not set up in the database yet. Run the <code>job_application_emails</code> migration. ({loadError})
      </p>
    );
  }

  return (
    <section className="jt-mail" aria-label="Ready to send">
      <div className="jt-mail-bar">
        <div>
          <strong>{sending ? "Sending is on" : "Sending is off"}</strong>
          <p className="jt-meta">
            {sending
              ? `Approved emails go out on weekdays, 9:30 AM to 6:00 PM where the job is: Sydney time for jobs in Australia (about 4:00 AM to 12:30 PM IST), India time for the rest. 10 to 20 minutes apart, at most ${DAILY_LIMIT} a day for each.`
              : "You can review and approve. Approved emails wait here until you turn sending on."}
          </p>
        </div>
        <button type="button" className="jt-btn jt-btn-ghost" onClick={() => onSending(!sending)}>
          {sending ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />} {sending ? "Pause sending" : "Turn sending on"}
        </button>
      </div>

      <SalaryForm pay={pay} onSave={onSavePay} />

      <div className="jt-mail-head">
        <h2>To review ({shown.length})</h2>
        <button type="button" className="jt-btn" disabled={busy || sendable.length === 0} onClick={() => void sendChosen()}>
          <Send size={16} aria-hidden /> {sending ? "Send" : "Approve"} {count(sendable.length, "email")}
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="jt-meta">No open job has an email address right now. New ones appear here after each crawl.</p>
      ) : null}
      <ul className="jt-unfit-list">
        {shown.map((draft) => {
          const { job } = draft;
          const edit = current(draft);
          const error = problem(edit);
          return (
            <li key={job.id} className="jt-mail-draft">
              <input
                type="checkbox"
                checked={chosen.includes(draft)}
                onChange={(event) => setTicks((all) => ({ ...all, [job.id]: event.target.checked }))}
                aria-label={`Send the email for ${job.title}`}
              />
              <div className="jt-unfit-job">
                <button type="button" className="jt-row-open" onClick={() => onOpen(job.id)}>
                  {job.title}
                </button>
                <span className="jt-meta">
                  {job.company?.name ?? "Unknown company"} · match {job.match_score} · to <strong>{edit.to}</strong>
                  {draft.source && edit.to === draft.original.to ? (
                    <>
                      {" "}
                      (from{" "}
                      <a href={draft.source} target="_blank" rel="noreferrer">
                        {hostOf(draft.source)}
                      </a>
                      )
                    </>
                  ) : null}
                </span>
                {draft.others.length > 0 ? (
                  <span className="jt-meta" title={draft.others.map((other) => other.title).join("\n")}>
                    Best of {draft.others.length + 1} openings at this company. The others stay on the board.
                  </span>
                ) : null}
                {draft.warnings.map((warning) => (
                  <p key={warning} className="jt-mail-warning">
                    <AlertTriangle size={14} aria-hidden /> {warning}
                  </p>
                ))}
                <details className="jt-mail-edit">
                  <summary>Preview and edit</summary>
                  <div onBlur={() => void save(draft, "draft")}>
                    <label>
                      To
                      <input type="email" value={edit.to} onChange={(event) => change(draft, { to: event.target.value })} />
                    </label>
                    <label>
                      Subject
                      <input type="text" value={edit.subject} onChange={(event) => change(draft, { subject: event.target.value })} />
                    </label>
                    <label>
                      Email
                      <textarea rows={14} value={edit.body} onChange={(event) => change(draft, { body: event.target.value })} />
                    </label>
                    <label>
                      Attachment
                      <select value={edit.resume} onChange={(event) => change(draft, { resume: event.target.value as Resume })}>
                        {Object.entries(RESUMES).map(([id, { label }]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {error ? (
                    <p className="jt-dialog-error" role="alert">
                      {error}
                    </p>
                  ) : null}
                  <div className="jt-unfit-actions">
                    <button type="button" className="jt-btn jt-btn-ghost" disabled={busy || Boolean(error)} onClick={() => void test(draft)}>
                      Send a test to me
                    </button>
                    <a className="jt-btn jt-btn-ghost" href={RESUMES[edit.resume].file} target="_blank" rel="noreferrer">
                      Open resume
                    </a>
                    {isEdited(draft) ? (
                      <button type="button" className="jt-btn jt-btn-ghost" disabled={busy} onClick={() => void reset(draft)}>
                        Reset to original
                      </button>
                    ) : null}
                  </div>
                </details>
              </div>
              <button type="button" className="jt-btn jt-btn-ghost" onClick={() => void save(draft, "skipped")}>
                Skip
              </button>
            </li>
          );
        })}
      </ul>

      {queued.length > 0 ? (
        <>
          <h2>Approved, waiting to go ({queued.length})</h2>
          <ul className="jt-unfit-list">
            {queued.map((email) =>
              email.status === "sending"
                ? row(email, "Sending now")
                : row(email, [RESUMES[email.resume].label, isInAustralia(jobOf(email)?.location) ? "Sydney hours" : ""].filter(Boolean).join(" · "), {
                    label: "Cancel",
                    run: () => moveTo(email, "draft"),
                  }),
            )}
          </ul>
        </>
      ) : null}

      {failed.length > 0 ? (
        <>
          <h2>Not sent ({failed.length})</h2>
          <ul className="jt-unfit-list">
            {failed.map((email) => row(email, "", { label: "Back to review", run: () => moveTo(email, "draft") }))}
          </ul>
        </>
      ) : null}

      {sent.length > 0 ? (
        <details className="jt-mail-past">
          <summary>Sent ({sent.length})</summary>
          <ul className="jt-unfit-list">{sent.map((email) => row(email, when(email.sent_at)))}</ul>
        </details>
      ) : null}

      {skipped.length > 0 ? (
        <details className="jt-mail-past">
          <summary>Skipped ({skipped.length})</summary>
          <ul className="jt-unfit-list">
            {skipped.map((email) => row(email, "", { label: "Back to review", run: () => moveTo(email, "draft") }))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
