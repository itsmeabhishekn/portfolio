"use client";

import { addDays } from "@htracker/lib/dates";
import { shortDate, sourceLabel } from "@job-tracker/lib/board";
import { isInAustralia, WORK_RIGHTS_NOTE } from "@job-tracker/lib/australia";
import { applyPriority } from "@job-tracker/lib/priority";
import { STATUSES, STATUS_LABELS, type Job, type JobStatus } from "@job-tracker/lib/types";

export function ScoreChip({ score }: { score: number }) {
  const band = score >= 75 ? "high" : score >= 55 ? "mid" : score >= 40 ? "low" : "poor";
  return (
    <span className={`jt-score is-${band}`} title={`Match score ${score} of 100`}>
      {score}
    </span>
  );
}

type Props = {
  job: Job;
  isLatest: boolean;
  today: string;
  dragging: boolean;
  onOpen: () => void;
  onMove: (status: JobStatus) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
};

export function JobCard({ job, isLatest, today, dragging, onOpen, onMove, onDragStart, onDragEnd }: Props) {
  const followUpDue = job.follow_up_date && job.follow_up_date <= today;
  const deadlineSoon = job.deadline && job.deadline >= today && job.deadline <= addDays(today, 7);
  const deciding = job.status === "new" || job.status === "shortlisted";
  const priority = deciding ? applyPriority(job, today) : null;
  // Only worth flagging while still deciding; it is why the card sank in the column.
  const closed = deciding && job.deadline && job.deadline.slice(0, 10) < today;
  const australia = isInAustralia(job.location);

  return (
    <article
      className={`jt-card ${isLatest ? "is-latest" : ""} ${australia ? "is-australia" : ""} ${dragging ? "is-dragging" : ""}`}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", job.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
    >
      <button
        type="button"
        className="jt-card-open"
        onClick={onOpen}
        title={priority ? `Apply priority ${priority.value}: ${priority.reasons.join(" · ")}` : undefined}
      >
        <span className="jt-card-head">
          <ScoreChip score={job.match_score} />
          {isLatest ? <span className="jt-badge">New</span> : null}
          {australia ? (
            <span className="jt-badge is-australia" title={WORK_RIGHTS_NOTE}>
              AU work rights
            </span>
          ) : null}
          {followUpDue ? (
            <span className="jt-card-note is-alert">{job.follow_up_date! < today ? "Follow-up overdue" : "Follow up today"}</span>
          ) : closed ? (
            <span className="jt-card-note">Expired</span>
          ) : deadlineSoon ? (
            <span className="jt-card-note">Closing soon</span>
          ) : null}
        </span>
        <span className="jt-card-title">{job.title}</span>
        <span className="jt-card-company">{job.company?.name ?? "Unknown company"}</span>
        <span className="jt-card-meta">
          {job.location || "Location not stated"}
          {job.work_mode !== "unknown" && !job.location?.toLowerCase().includes(job.work_mode) ? ` · ${job.work_mode}` : ""}
        </span>
        <span className="jt-card-foot">
          <span>{sourceLabel(job.source)}</span>
        </span>
        <span className="jt-card-dates">
          <span>{job.posted_date ? `Posted ${shortDate(job.posted_date, today)}` : "Posted date not stated"}</span>
          <span>
            {job.deadline
              ? `${job.deadline.slice(0, 10) < today ? "Expired" : "Expires"} ${shortDate(job.deadline, today)}`
              : "No expiry date stated"}
          </span>
        </span>
      </button>
      {/* Touch screens have no drag and drop: move with this instead. */}
      <select
        className="jt-card-move"
        value={job.status}
        aria-label={`Move ${job.title}`}
        onChange={(event) => onMove(event.target.value as JobStatus)}
      >
        {STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_LABELS[status]}
          </option>
        ))}
      </select>
    </article>
  );
}

