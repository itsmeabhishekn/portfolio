"use client";

import type { DashboardView } from "@htracker/lib/view-pref";

/** Habits / Tasks switch, with a count of tasks due on the Tasks tab. */
export function ViewSwitch({
  view,
  onView,
  taskBadge,
}: {
  view: DashboardView;
  onView: (view: DashboardView) => void;
  /** Open tasks due today or earlier. */
  taskBadge: { count: number; overdue: boolean };
}) {
  return (
    <div className="htr-views" role="tablist" aria-label="View">
      {(["habits", "tasks"] as const).map((name) => (
        <button
          key={name}
          type="button"
          role="tab"
          aria-selected={view === name}
          className={`htr-view ${view === name ? "is-on" : ""}`}
          onClick={() => onView(name)}
        >
          {name === "habits" ? "Habits" : "Tasks"}
          {name === "tasks" && taskBadge.count > 0 ? (
            <span
              className={`htr-view-badge ${taskBadge.overdue ? "is-overdue" : ""}`}
              aria-label={`${taskBadge.count} due${taskBadge.overdue ? ", some overdue" : ""}`}
            >
              {taskBadge.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
