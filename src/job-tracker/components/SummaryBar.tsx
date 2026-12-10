"use client";

import { BellRing, CalendarClock, Send, Sparkles, Target, Trophy } from "lucide-react";
import { DAILY_APPLY_GOAL, type Focus } from "@job-tracker/lib/board";

type Props = {
  summary: { appliedToday: number; newToday: number; appliedThisWeek: number; followUpsDue: number; deadlinesSoon: number };
  focus: Focus;
  onFocus: (focus: Exclude<Focus, null>) => void;
};

export function SummaryBar({ summary, focus, onFocus }: Props) {
  const tiles: { key: Exclude<Focus, null>; label: string; value: number; icon: React.ReactNode; tone?: string }[] = [
    { key: "new-today", label: "New today", value: summary.newToday, icon: <Sparkles size={16} aria-hidden /> },
    { key: "applied-week", label: "Applied this week", value: summary.appliedThisWeek, icon: <Send size={16} aria-hidden /> },
    {
      key: "follow-ups",
      label: "Follow-ups due",
      value: summary.followUpsDue,
      icon: <BellRing size={16} aria-hidden />,
      tone: summary.followUpsDue > 0 ? "warn" : undefined,
    },
    {
      key: "deadlines",
      label: "Deadlines in 7 days",
      value: summary.deadlinesSoon,
      icon: <CalendarClock size={16} aria-hidden />,
      tone: summary.deadlinesSoon > 0 ? "warn" : undefined,
    },
  ];

  const done = summary.appliedToday;
  const hit = done >= DAILY_APPLY_GOAL;
  const goalOn = focus === "applied-today";

  return (
    <section className="jt-summary" aria-label="Summary">
      <button
        type="button"
        className={`jt-tile jt-goal ${hit ? "is-hit" : ""} ${goalOn ? "is-active" : ""}`}
        aria-pressed={goalOn}
        title={goalOn ? "Show all jobs" : "Show only: applied today"}
        onClick={() => onFocus("applied-today")}
      >
        <span className="jt-tile-label">
          {hit ? <Trophy size={16} aria-hidden /> : <Target size={16} aria-hidden />}
          {hit ? "Daily goal hit" : "Applied today"}
        </span>
        <span className="jt-tile-value">
          {done}
          <span className="jt-goal-of">/{DAILY_APPLY_GOAL}</span>
        </span>
        <span
          className="jt-goal-bar"
          role="progressbar"
          aria-label="Daily application goal"
          aria-valuemin={0}
          aria-valuemax={DAILY_APPLY_GOAL}
          aria-valuenow={Math.min(done, DAILY_APPLY_GOAL)}
        >
          {Array.from({ length: DAILY_APPLY_GOAL }, (_, i) => (
            <span key={i} className={i < done ? "is-on" : ""} />
          ))}
        </span>
        <span className="jt-goal-note">
          {hit
            ? done > DAILY_APPLY_GOAL
              ? `${done - DAILY_APPLY_GOAL} over. Nice.`
              : "Done for today."
            : `${DAILY_APPLY_GOAL - done} to go`}
        </span>
      </button>
      {tiles.map((tile) => (
        <button
          key={tile.key}
          type="button"
          className={`jt-tile ${focus === tile.key ? "is-active" : ""} ${tile.tone === "warn" ? "is-warn" : ""}`}
          aria-pressed={focus === tile.key}
          title={focus === tile.key ? "Show all jobs" : `Show only: ${tile.label.toLowerCase()}`}
          onClick={() => onFocus(tile.key)}
        >
          <span className="jt-tile-label">
            {tile.icon}
            {tile.label}
          </span>
          <span className="jt-tile-value">{tile.value}</span>
        </button>
      ))}
    </section>
  );
}
