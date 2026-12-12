"use client";

import { useState } from "react";
import { shortDate, sourceLabel, unfitReasonLabel } from "@job-tracker/lib/board";
import type { Job } from "@job-tracker/lib/types";

type Props = {
  /** Jobs marked "not a fit", after search and the other filters. */
  jobs: Job[];
  today: string;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onRestore: (id: string) => void;
};

const AUTO = "auto";
const NO_REASON = "none";

const tagsOf = (job: Job) => [
  ...(job.unfit_reasons.length > 0 ? job.unfit_reasons : [NO_REASON]),
  ...(job.unfit_auto ? [AUTO] : []),
];

const tagLabel = (tag: string) =>
  tag === AUTO ? "Caught by a rule" : tag === NO_REASON ? "No reason yet" : unfitReasonLabel(tag);

/** Rejected jobs with their reasons: the raw material for new crawler rules. */
export function UnfitList({ jobs, today, onOpen, onEdit, onRestore }: Props) {
  const [tag, setTag] = useState<string | null>(null);

  const counts = new Map<string, number>();
  for (const job of jobs) for (const t of tagsOf(job)) counts.set(t, (counts.get(t) ?? 0) + 1);
  // The picked tag can run out of jobs after a restore or a new search.
  const active = tag && counts.has(tag) ? tag : null;
  const rows = jobs
    .filter((job) => !active || tagsOf(job).includes(active))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  if (jobs.length === 0) return <p className="jt-empty-inline">No jobs marked as not a fit match these filters.</p>;

  return (
    <section className="jt-unfit" aria-label="Not a fit">
      <div className="jt-unfit-tags" role="group" aria-label="Filter by reason">
        <button type="button" aria-pressed={active === null} onClick={() => setTag(null)}>
          All <strong>{jobs.length}</strong>
        </button>
        {[...counts]
          .sort((a, b) => b[1] - a[1])
          .map(([key, count]) => (
            <button key={key} type="button" aria-pressed={active === key} onClick={() => setTag(active === key ? null : key)}>
              {tagLabel(key)} <strong>{count}</strong>
            </button>
          ))}
      </div>
      <ul className="jt-unfit-list">
        {rows.map((job) => (
          <li key={job.id}>
            <div className="jt-unfit-job">
              <button type="button" className="jt-row-open" onClick={() => onOpen(job.id)}>
                {job.title}
              </button>
              <span className="jt-meta">
                {[
                  job.company?.name,
                  job.location,
                  sourceLabel(job.source),
                  job.posted_date ? `Posted ${shortDate(job.posted_date, today)}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <p className="jt-chips">
                {tagsOf(job).map((t) => (
                  <span key={t}>{tagLabel(t)}</span>
                ))}
              </p>
              {job.unfit_comment ? <p className="jt-unfit-comment">{job.unfit_comment}</p> : null}
            </div>
            <div className="jt-unfit-actions">
              <button type="button" className="jt-btn jt-btn-ghost" onClick={() => onEdit(job.id)}>
                Edit reason
              </button>
              <button type="button" className="jt-btn jt-btn-ghost" onClick={() => onRestore(job.id)}>
                Move back to New
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
