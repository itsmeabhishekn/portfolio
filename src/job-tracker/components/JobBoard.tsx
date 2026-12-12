"use client";

import { useState } from "react";
import { JobCard } from "@job-tracker/components/JobCard";
import { byApplyPriority } from "@job-tracker/lib/priority";
import { STATUSES, STATUS_LABELS, type Job, type JobStatus } from "@job-tracker/lib/types";

const PAGE = 60;

type Props = {
  jobs: Job[];
  latestRunId: string | null;
  today: string;
  /** "Not a fit" jobs live in their own view; the column only takes drops. */
  unfitCount: number;
  onShowUnfit: () => void;
  onMove: (id: string, status: JobStatus) => void;
  onOpen: (id: string) => void;
};

export function JobBoard({ jobs, latestRunId, today, unfitCount, onShowUnfit, onMove, onOpen }: Props) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStatus, setOverStatus] = useState<JobStatus | null>(null);
  /** Phones show one stage at a time. */
  const [stage, setStage] = useState<JobStatus>("new");
  const [limits, setLimits] = useState<Partial<Record<JobStatus, number>>>({});

  const byStatus = new Map<JobStatus, Job[]>(STATUSES.map((status) => [status, []]));
  for (const job of jobs) byStatus.get(job.status)?.push(job);
  const fresh = (job: Job) => Number(job.first_seen_run_id === latestRunId);
  const byPriority = byApplyPriority(today);
  for (const [status, list] of byStatus) {
    list.sort(
      status === "new" || status === "shortlisted"
        ? // Still deciding to apply: match × freshness × deadline (lib/priority.ts).
          byPriority
        : // Already in motion: latest crawl first, then best match.
          (a, b) => fresh(b) - fresh(a) || b.match_score - a.match_score,
    );
  }

  return (
    <>
      <div className="jt-stages" role="group" aria-label="Stage">
        {STATUSES.map((status) => (
          <button key={status} type="button" aria-pressed={stage === status} onClick={() => setStage(status)}>
            {STATUS_LABELS[status]}
            <span>{status === "not_interested" ? unfitCount : (byStatus.get(status)?.length ?? 0)}</span>
          </button>
        ))}
      </div>
      <section className="jt-board" aria-label="Board">
        {STATUSES.map((status) => {
          const list = byStatus.get(status) ?? [];
          const limit = limits[status] ?? PAGE;
          return (
            <div
              key={status}
              className={`jt-column ${stage === status ? "is-stage" : ""} ${overStatus === status && dragId ? "is-over" : ""}`}
              onDragOver={(event) => {
                if (!dragId) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (overStatus !== status) setOverStatus(status);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOverStatus(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                const id = event.dataTransfer.getData("text/plain") || dragId;
                setDragId(null);
                setOverStatus(null);
                if (id) onMove(id, status);
              }}
            >
              <header className="jt-column-head">
                <h2>{STATUS_LABELS[status]}</h2>
                <span>{status === "not_interested" ? unfitCount : list.length}</span>
              </header>
              <div className="jt-column-list">
                {list.slice(0, limit).map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    isLatest={Boolean(latestRunId && job.first_seen_run_id === latestRunId)}
                    today={today}
                    dragging={dragId === job.id}
                    onOpen={() => onOpen(job.id)}
                    onMove={(next) => onMove(job.id, next)}
                    onDragStart={() => setDragId(job.id)}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverStatus(null);
                    }}
                  />
                ))}
                {list.length > limit ? (
                  <button type="button" className="jt-link" onClick={() => setLimits((l) => ({ ...l, [status]: limit + PAGE }))}>
                    Show {Math.min(PAGE, list.length - limit)} more
                  </button>
                ) : null}
                {status === "not_interested" ? (
                  <>
                    <p className="jt-column-empty">Drop a job here to record why it is not a fit.</p>
                    {unfitCount > 0 ? (
                      <button type="button" className="jt-link" onClick={onShowUnfit}>
                        Review {unfitCount}
                      </button>
                    ) : null}
                  </>
                ) : list.length === 0 ? (
                  <p className="jt-column-empty">No jobs at this stage</p>
                ) : null}
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
}
