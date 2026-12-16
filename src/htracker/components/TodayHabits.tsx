"use client";

import { Check, ChevronDown, ChevronRight, Minus, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { addDays } from "@htracker/lib/dates";
import { isScheduled, SLOTS } from "@htracker/lib/schedule";
import { NO_SNOOZES, readSnoozes, snooze, subscribeSnoozes } from "@htracker/lib/snooze";
import {
  atRiskNotes,
  doneInLastWeek,
  isOpen,
  skipsLeft,
  STALLED_DAYS,
  stalledFor,
  statusOf,
  streakLabel,
  weekProgress,
} from "@htracker/lib/stats";
import type { Checkin, CheckinStatus, Habit } from "@htracker/lib/types";

/** How long a tapped habit stays put before it changes section. */
const SETTLE_MS = 1000;

/**
 * Today's habits: what is left, grouped by time of day, over a collapsed
 * section of what is closed: done, slipped, not possible today, or already at
 * its weekly target. Habits not scheduled today are left out. Rows only change section once tapping pauses, so
 * they never shift under the finger between two quick ticks.
 */
export function TodayHabits({
  today,
  habits,
  checkins,
  busy,
  onMark,
  onChange,
  onPause,
}: {
  today: string;
  habits: Habit[];
  checkins: Checkin[];
  busy: boolean;
  onMark: (habitId: string, day: string, status: CheckinStatus | null) => void;
  /** Opens the habit's settings. */
  onChange: (habitId: string) => void;
  onPause: (habitId: string, archived: boolean) => void;
}) {
  // Habits tapped a moment ago, and whether each was in the closed section then.
  const [held, setHeld] = useState<Record<string, boolean>>({});
  // Null until the visitor opens or closes that section; it opens by itself once nothing is left.
  const [showDone, setShowDone] = useState<boolean | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const isClosed = (habit: Habit) =>
    held[habit.id] ?? !isOpen(habit, checkins, today);
  // An off day hides the habit, unless it was done anyway.
  const shown = habits.filter(
    (habit) =>
      habit.id in held ||
      isScheduled(habit, today) ||
      statusOf(checkins, habit.id, today) !== null,
  );
  const left = shown.filter((habit) => !isClosed(habit));
  const closed = shown.filter(isClosed);
  const groups = SLOTS.map(({ slot, label }) => ({
    label,
    habits: left.filter((habit) => habit.slot === slot),
  })).filter((group) => group.habits.length > 0);
  // One "Any time" heading over everything would say nothing.
  const headed = left.some((habit) => habit.slot !== "any");
  const doneCount = closed.filter(
    (habit) => statusOf(checkins, habit.id, today) === "done",
  ).length;
  const metCount = closed.filter(
    (habit) => statusOf(checkins, habit.id, today) === null && !isOpen(habit, checkins, today),
  ).length;
  const notToday = closed.length - doneCount - metCount;
  const atRisk = atRiskNotes(habits, checkins, today);

  const snoozes = useSyncExternalStore(subscribeSnoozes, readSnoozes, () => NO_SNOOZES);
  const stalled = left.find(
    (habit) =>
      !(today < (snoozes[habit.id] ?? "")) &&
      stalledFor(habit, checkins, today) > 0,
  );
  const open = showDone ?? left.length === 0;

  function settle() {
    const buttons = [...(root.current?.querySelectorAll("button") ?? [])];
    const at = buttons.findIndex((button) => button === document.activeElement);
    flushSync(() => setHeld({}));
    // The focused row may have moved away: keep keyboard users on the next one.
    if (at >= 0 && !buttons[at].isConnected) {
      const next = buttons.slice(at).find((button) => button.isConnected);
      (next ?? root.current?.querySelector("button"))?.focus({ preventScroll: true });
    }
  }

  function tap(habit: Habit, status: CheckinStatus | null) {
    const place = isClosed(habit);
    setHeld((cur) => ({ ...cur, [habit.id]: place }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(settle, SETTLE_MS);
    onMark(habit.id, today, status);
  }

  return (
    <div ref={root}>
      {stalled ? (
        <StalledPrompt
          habit={stalled}
          busy={busy}
          days={stalledFor(stalled, checkins, today)}
          onChange={() => onChange(stalled.id)}
          onPause={() => onPause(stalled.id, true)}
          onKeep={() => snooze(stalled.id, addDays(today, STALLED_DAYS))}
        />
      ) : null}
      {left.length > 0 ? (
        groups.map((group) => (
          <section key={group.label}>
            {headed ? <h3 className="htr-slot">{group.label}</h3> : null}
            <HabitRows
              habits={group.habits}
              today={today}
              checkins={checkins}
              atRisk={atRisk}
              onTap={tap}
            />
          </section>
        ))
      ) : (
        <p className="htr-empty">{doneCount < closed.length || closed.length === 0 ? "Nothing left for today." : "All done today."}</p>
      )}
      {closed.length > 0 ? (
        <>
          <button
            type="button"
            className="htr-tdone-toggle htr-quests-done"
            aria-expanded={open}
            onClick={() => setShowDone(!open)}
          >
            {open ? (
              <ChevronDown className="htr-ico" aria-hidden="true" />
            ) : (
              <ChevronRight className="htr-ico" aria-hidden="true" />
            )}
            {[
              doneCount > 0 ? `Done (${doneCount})` : "",
              metCount > 0 ? `Target met (${metCount})` : "",
              notToday > 0 ? `Not today (${notToday})` : "",
            ]
              .filter(Boolean)
              .join(", ") || "Done (0)"}
          </button>
          {open ? <HabitRows habits={closed} today={today} checkins={checkins} onTap={tap} /> : null}
        </>
      ) : null}
    </div>
  );
}

function HabitRows({
  habits,
  today,
  checkins,
  atRisk,
  onTap,
}: {
  habits: Habit[];
  today: string;
  checkins: Checkin[];
  atRisk?: Map<string, string>;
  onTap: (habit: Habit, status: CheckinStatus | null) => void;
}) {
  // The habit whose "not today" choices are showing.
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <ul className="htr-quests">
      {habits.map((habit) => {
        const status = statusOf(checkins, habit.id, today);
        const weekly = habit.per_week !== null;
        const closed = status === "slipped" || status === "skipped";
        const canClose = isOpen(habit, checkins, today);
        const open = openId === habit.id && canClose;
        const choicesId = `not-today-${habit.id}`;
        const skips = skipsLeft(habit, checkins, today);

        return (
          <li key={habit.id}>
            <div className="htr-quest-row">
              <button
                className={`htr-quest ${status === "done" ? "is-on" : ""} ${closed ? "is-closed" : ""}`}
                type="button"
                aria-pressed={closed ? undefined : status === "done"}
                title={closed ? "Tap to reopen" : undefined}
                onClick={() => onTap(habit, status === null ? "done" : null)}
              >
                <span className="htr-mark" aria-hidden="true">
                  {status === "done" ? <Check size={18} strokeWidth={3} className="pop" /> : null}
                  {status === "slipped" ? <X size={18} strokeWidth={3} /> : null}
                  {status === "skipped" ? <Minus size={18} strokeWidth={3} /> : null}
                </span>
                <span className="htr-name">
                  {habit.name}
                  {habit.smallest && status === null ? (
                    <span className="htr-smallest">Or just: {habit.smallest}</span>
                  ) : null}
                </span>
                <RowNote habit={habit} checkins={checkins} today={today} risk={atRisk?.get(habit.id)} />
              </button>
              {canClose ? (
                <button
                  className="htr-icon-btn"
                  type="button"
                  aria-expanded={weekly ? undefined : open}
                  aria-controls={open ? choicesId : undefined}
                  aria-label={`Not today: ${habit.name}`}
                  title="Not today"
                  onClick={() =>
                    // No single day is a miss for a weekly target: just put it away.
                    weekly ? onTap(habit, "slipped") : setOpenId(open ? null : habit.id)
                  }
                >
                  <X className="htr-ico" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            {open ? (
              <div className="htr-choices" id={choicesId}>
                <button className="htr-act" type="button" onClick={() => onTap(habit, "slipped")}>
                  Slipped
                </button>
                <button
                  className="htr-act"
                  type="button"
                  disabled={skips === 0}
                  onClick={() => onTap(habit, "skipped")}
                >
                  Can’t today
                </button>
                <p>
                  Slipped ends the streak. Can’t today pauses it:{" "}
                  {skips === 0 ? "none left this week." : `${skips} left this week.`}
                </p>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function RowNote({
  habit,
  checkins,
  today,
  risk,
}: {
  habit: Habit;
  checkins: Checkin[];
  today: string;
  risk: string | undefined;
}) {
  const status = statusOf(checkins, habit.id, today);
  const streak = streakLabel(habit, checkins, today);
  const progress = weekProgress(habit, checkins, today);
  if (risk && status === null) return <span className="htr-risk">{risk}</span>;

  let note = streak;
  if (progress) {
    note = [
      status === "slipped" || status === "skipped" ? "Not today" : "",
      `${progress.done} of ${progress.target} this week`,
      streak,
    ]
      .filter(Boolean)
      .join(", ");
  } else if (status === "slipped") {
    // Out of seven days only means something for a daily habit.
    note = habit.days
      ? "Slipped"
      : `Slipped, ${doneInLastWeek(habit.id, checkins, today)} of last 7 days`;
  } else if (status === "skipped") {
    note = streak ? `Can’t today, ${streak} kept` : "Can’t today";
  }
  return note ? <span className="htr-streak-chip">{note}</span> : null;
}

/** For a habit long left undone: change it or rest it, rather than nag. */
function StalledPrompt({
  habit,
  days,
  busy,
  onChange,
  onPause,
  onKeep,
}: {
  habit: Habit;
  days: number;
  busy: boolean;
  onChange: () => void;
  onPause: () => void;
  onKeep: () => void;
}) {
  return (
    <section className="htr-stalled" aria-label={`Rethink ${habit.name}`}>
      <p>
        <strong>{habit.name}</strong> hasn’t happened in {days} days. Make it smaller, do it less
        often, or pause it.
      </p>
      <div className="htr-stalled-acts">
        <button className="htr-act" type="button" onClick={onChange}>
          Change it
        </button>
        <button className="htr-act" type="button" disabled={busy} onClick={onPause}>
          Pause it
        </button>
        <button className="htr-act" type="button" onClick={onKeep}>
          Keep as is
        </button>
      </div>
    </section>
  );
}
