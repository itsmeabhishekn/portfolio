"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { UNFIT_REASONS, type Job, type UnfitReason } from "@job-tracker/lib/types";

export type UnfitPatch = Pick<Job, "status" | "unfit_reasons" | "unfit_comment" | "unfit_auto">;

type Props = {
  job: Job;
  /** Why the last save failed; shown here because the page is behind the dialog. */
  error: string;
  onClose: () => void;
  onSave: (patch: UnfitPatch) => Promise<boolean>;
};

/** Asks why a job is not a fit. Opens wherever a job is moved to that status. */
export function UnfitDialog({ job, error, onClose, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reasons, setReasons] = useState<string[]>(job.unfit_reasons);
  const [comment, setComment] = useState(job.unfit_comment ?? "");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const toggle = (reason: UnfitReason) =>
    setReasons((current) => (current.includes(reason) ? current.filter((r) => r !== reason) : [...current, reason]));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    const ok = await onSave({
      status: "not_interested",
      unfit_reasons: reasons,
      unfit_comment: comment.trim() || null,
      unfit_auto: false,
    });
    setSaving(false);
    setFailed(!ok);
    if (ok) onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="jt-dialog"
      aria-labelledby="jt-unfit-title"
      onClose={onClose}
      // Escape closes this dialog only, not the drawer under it.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form onSubmit={(event) => void submit(event)}>
        <h2 id="jt-unfit-title">Why is this not a fit?</h2>
        <p className="jt-meta">
          {job.title}
          {job.company ? `, ${job.company.name}` : ""}
        </p>
        <fieldset>
          <legend className="jt-meta">Pick at least one</legend>
          {Object.entries(UNFIT_REASONS).map(([reason, label]) => (
            <label key={reason} className="jt-check">
              <input type="checkbox" checked={reasons.includes(reason)} onChange={() => toggle(reason as UnfitReason)} />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="jt-dialog-comment">
          Comment (optional)
          <textarea
            rows={3}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="What should have filtered this out?"
          />
        </label>
        {failed ? (
          <p className="jt-dialog-error" role="alert">
            {error || "Could not save. Try again."}
          </p>
        ) : null}
        <div className="jt-dialog-actions">
          <button type="button" className="jt-btn jt-btn-ghost" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="jt-btn" disabled={saving || reasons.length === 0}>
            {saving ? "Saving…" : "Save as not a fit"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
