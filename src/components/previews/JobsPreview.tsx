"use client";

import { useState } from "react";
import { PreviewPanel } from "./PreviewPanel";

export type PreviewJob = {
  id: string;
  title: string;
  company: string;
  score: number;
  reasons: string[];
};

/** Job tracker in miniature: open a role to see why it scored what it did. */
export function JobsPreview({ jobs }: { jobs: PreviewJob[] }) {
  const [open, setOpen] = useState<string | null>(jobs[0]?.id ?? null);

  return (
    <PreviewPanel title="New roles" status={String(jobs.length)}>
      {jobs.map((job) => {
        const expanded = open === job.id;
        return (
          <div key={job.id} className="border-t border-line">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={`why-${job.id}`}
              onClick={() => setOpen(expanded ? null : job.id)}
              className="flex w-full cursor-pointer items-center gap-3 py-2.5 text-left text-[0.9375rem] leading-snug"
            >
              <strong
                className="w-10.5 flex-none rounded-lg py-1.5 text-center font-semibold tabular-nums"
                style={{ background: "var(--jobs-soft)", color: "var(--jobs-strong)" }}
              >
                {job.score}
              </strong>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{job.title}</span>
                <span className="text-muted">{job.company}</span>
              </span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className={`flex-none transition-transform ${expanded ? "rotate-180" : ""}`}
              >
                <path d="M4 6l4 4 4-4" />
              </svg>
            </button>
            <ul id={`why-${job.id}`} hidden={!expanded} className="pb-3 pl-13.5 text-sm text-muted">
              {job.reasons.map((reason) => {
                // "Location: Kochi +30" → the text, then its points.
                const [, text, points] = reason.match(/^(.*) ([+-]\d+)$/) ?? [null, reason, ""];
                return (
                  <li key={reason} className="flex justify-between gap-3 py-0.5">
                    <span>{text}</span>
                    <span className="flex-none font-medium tabular-nums text-ink">{points}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </PreviewPanel>
  );
}
