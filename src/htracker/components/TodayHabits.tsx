"use client";

import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { habitStreak, isChecked } from "@htracker/lib/stats";
import type { Checkin, Habit } from "@htracker/lib/types";

/** How long a tapped habit stays put before it changes section. */
const SETTLE_MS = 1000;

/**
 * Today's habits: what is left, in the order set in Edit, over a collapsed
 * section of what is done. Rows only change section once tapping pauses, so
 * they never shift under the finger between two quick ticks.
 */
export function TodayHabits({
  today,
  habits,
  checkins,
  onToggle,
}: {
  today: string;
  habits: Habit[];
  checkins: Checkin[];
  onToggle: (habitId: string, day: string) => void;
}) {
  // Habits tapped a moment ago, and whether each was in the Done section then.
  const [held, setHeld] = useState<Record<string, boolean>>({});
  // Null until the visitor opens or closes Done; it then opens once all is done.
  const [showDone, setShowDone] = useState<boolean | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const inDone = (habit: Habit) => held[habit.id] ?? isChecked(checkins, habit.id, today);
  const left = habits.filter((habit) => !inDone(habit));
  const done = habits.filter(inDone);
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

  function tap(habit: Habit) {
    const place = inDone(habit);
    setHeld((cur) => ({ ...cur, [habit.id]: place }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(settle, SETTLE_MS);
    onToggle(habit.id, today);
  }

  return (
    <div ref={root}>
      {left.length > 0 ? (
        <HabitRows habits={left} today={today} checkins={checkins} onTap={tap} />
      ) : (
        <p className="htr-empty">All done today.</p>
      )}
      {done.length > 0 ? (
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
            Done ({done.length})
          </button>
          {open ? <HabitRows habits={done} today={today} checkins={checkins} onTap={tap} /> : null}
        </>
      ) : null}
    </div>
  );
}

function HabitRows({
  habits,
  today,
  checkins,
  onTap,
}: {
  habits: Habit[];
  today: string;
  checkins: Checkin[];
  onTap: (habit: Habit) => void;
}) {
  return (
    <ul className="htr-quests">
      {habits.map((habit) => {
        const on = isChecked(checkins, habit.id, today);
        const run = habitStreak(habit.id, checkins, today);

        return (
          <li key={habit.id}>
            <button
              className={`htr-quest ${on ? "is-on" : ""}`}
              type="button"
              aria-pressed={on}
              onClick={() => onTap(habit)}
            >
              <span className="htr-mark" aria-hidden="true">
                {on ? <Check size={18} strokeWidth={3} className="pop" /> : null}
              </span>
              <span className="htr-name">{habit.name}</span>
              {run > 0 ? <span className="htr-streak-chip">{run}-day streak</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
