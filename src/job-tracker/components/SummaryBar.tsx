"use client";

import type { Focus } from "@job-tracker/lib/board";

type Props = {
  summary: { appliedToday: number; newToday: number; appliedThisWeek: number; followUpsDue: number; deadlinesSoon: number };
  focus: Focus;
  onFocus: (focus: Exclude<Focus, null>) => void;
};

/** Counts that double as one-tap filters. Tap again to clear. */
export function SummaryBar({ summary, focus, onFocus }: Props) {
  const chips: { key: Exclude<Focus, null>; label: string; value: number; urgent?: boolean }[] = [
    { key: "new-today", label: "New today", value: summary.newToday },
    { key: "follow-ups", label: "Follow-ups due", value: summary.followUpsDue, urgent: true },
    { key: "deadlines", label: "Closing this week", value: summary.deadlinesSoon, urgent: true },
    { key: "applied-today", label: "Applied today", value: summary.appliedToday },
    { key: "applied-week", label: "Applied this week", value: summary.appliedThisWeek },
  ];

  return (
    <div className="jt-chipbar" role="group" aria-label="Quick filters">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className={`jt-chip ${chip.urgent && chip.value > 0 ? "is-urgent" : ""}`}
          aria-pressed={focus === chip.key}
          onClick={() => onFocus(chip.key)}
        >
          {chip.label}
          <strong>{chip.value}</strong>
        </button>
      ))}
    </div>
  );
}
