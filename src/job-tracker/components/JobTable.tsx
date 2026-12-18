"use client";

import { useState } from "react";
import { ScoreChip } from "@job-tracker/components/JobCard";
import { isInAustralia, WORK_RIGHTS_NOTE } from "@job-tracker/lib/australia";
import { shortDate, sortJobs, sourceLabel, type SortKey } from "@job-tracker/lib/board";
import { STATUSES, STATUS_LABELS, type Job, type JobStatus } from "@job-tracker/lib/types";

type Props = {
  jobs: Job[];
  latestRunId: string | null;
  today: string;
  onMove: (id: string, status: JobStatus) => void;
  onOpen: (id: string) => void;
};

const COLUMNS: { key: SortKey | null; label: string }[] = [
  { key: "match_score", label: "Score" },
  { key: null, label: "Role" },
  { key: "company", label: "Company" },
  { key: null, label: "Location" },
  { key: "posted_date", label: "Posted" },
  { key: "deadline", label: "Expires" },
  { key: null, label: "Source" },
  { key: "status", label: "Status" },
];

export function JobTable({ jobs, latestRunId, today, onMove, onOpen }: Props) {
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "match_score", direction: "desc" });
  const rows = sortJobs(jobs, sort.key, sort.direction);

  function toggle(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "deadline" || key === "company" || key === "status" ? "asc" : "desc" },
    );
  }

  if (rows.length === 0) return <p className="jt-empty-inline">No jobs match these filters.</p>;

  return (
    <div className="jt-table-wrap">
      <table className="jt-table">
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <th
                key={column.label}
                aria-sort={column.key && sort.key === column.key ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
              >
                {column.key ? (
                  <button type="button" onClick={() => toggle(column.key!)}>
                    {column.label}
                    {sort.key === column.key ? (sort.direction === "asc" ? " ↑" : " ↓") : ""}
                  </button>
                ) : (
                  column.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((job) => {
            const latest = Boolean(latestRunId && job.first_seen_run_id === latestRunId);
            const australia = isInAustralia(job.location);
            const className = [latest && "is-latest", australia && "is-australia"].filter(Boolean).join(" ");
            return (
              <tr key={job.id} className={className || undefined} title={australia ? WORK_RIGHTS_NOTE : undefined}>
                <td>
                  <ScoreChip score={job.match_score} />
                </td>
                <td>
                  <button type="button" className="jt-row-open" onClick={() => onOpen(job.id)}>
                    {job.title}
                  </button>
                  {latest ? <span className="jt-badge">New</span> : null}
                  {job.experience_range ? <span className="jt-cell-sub">{job.experience_range}</span> : null}
                </td>
                <td>{job.company?.name ?? ""}</td>
                <td>
                  {job.location ?? ""}
                  {job.work_mode !== "unknown" ? <span className="jt-cell-sub">{job.work_mode}</span> : null}
                </td>
                <td>{shortDate(job.posted_date, today)}</td>
                <td className={job.deadline && job.deadline < today ? "is-past" : undefined}>{shortDate(job.deadline, today)}</td>
                <td>{sourceLabel(job.source)}</td>
                <td>
                  <select value={job.status} onChange={(event) => onMove(job.id, event.target.value as JobStatus)} aria-label={`Status of ${job.title}`}>
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
