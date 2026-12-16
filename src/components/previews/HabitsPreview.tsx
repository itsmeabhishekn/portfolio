"use client";

import { useState } from "react";
import { demoHabitBoard } from "@htracker/lib/demo-data";
import { habitStreak, isChecked, levelFromXp, XP_PER_CHECK } from "@htracker/lib/stats";
import { PreviewPanel, TickRow } from "./PreviewPanel";

/** Fixed, so the static HTML and the browser agree. No date is shown. */
const DAY = "2026-12-12";
const board = demoHabitBoard(DAY);
const habits = board.habits.slice(0, 4);

/** Habit Logs in miniature: the demo board and the app's own streak and XP rules. */
export function HabitsPreview() {
  const [checkins, setCheckins] = useState(board.checkins);
  const done = habits.filter((habit) => isChecked(checkins, habit.id, DAY)).length;
  const xp = board.xp + (checkins.length - board.checkins.length) * XP_PER_CHECK;
  const level = levelFromXp(xp);

  function toggle(habitId: string) {
    setCheckins((rows) =>
      isChecked(rows, habitId, DAY)
        ? rows.filter((row) => row.habit_id !== habitId || row.day !== DAY)
        : [...rows, { habit_id: habitId, day: DAY, user_id: "demo-user", status: "done", created_at: `${DAY}T07:00:00.000Z` }],
    );
  }

  return (
    <PreviewPanel title="Today" status={`${done} of ${habits.length}`}>
      {habits.map((habit) => (
        <TickRow key={habit.id} tone="habits" on={isChecked(checkins, habit.id, DAY)} onToggle={() => toggle(habit.id)}>
          <span className="min-w-0 flex-1 font-medium">{habit.name}</span>
          <span className="flex-none tabular-nums text-muted">{habitStreak(habit, checkins, DAY)} days</span>
        </TickRow>
      ))}
      <div className="flex items-center gap-3 border-t border-line pt-3 text-[0.9375rem]">
        <strong className="flex-none font-semibold" aria-live="polite">
          Level {level.level}
        </strong>
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-elevated" aria-hidden="true">
          <span
            className="block h-full rounded-full transition-[width] duration-500"
            style={{ width: `${level.pct}%`, background: "var(--habits-strong)" }}
          />
        </span>
        <span className="flex-none tabular-nums text-muted">
          {level.into}/{level.need} XP
        </span>
      </div>
    </PreviewPanel>
  );
}
