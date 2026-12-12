"use client";

import { Check, Plus } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  currentWeekDays,
  elapsedDays,
  monthLabel,
  monthWeekBands,
} from "@htracker/lib/dates";
import {
  consistencyBoard,
  currentStreak,
  habitStreak,
  isChecked,
  rangeFill,
  XP_PER_CHECK,
} from "@htracker/lib/stats";
import type { Checkin, Habit } from "@htracker/lib/types";
import type { DashboardView } from "@htracker/lib/view-pref";
import { QuestManager } from "@htracker/components/QuestManager";

type Props = {
  view: DashboardView;
  /** The Tasks view, shown in place of the habit board. */
  tasksView: ReactNode;
  /** Rail panel on the habits view listing tasks due today. */
  duePanel: ReactNode;
  today: string;
  habits: Habit[];
  checkins: Checkin[];
  draft: string;
  busy: boolean;
  message: string;
  onDraft: (value: string) => void;
  onAdd: (event: FormEvent) => void;
  onToggle: (habitId: string, day: string) => void;
  onReorder: (orderedIds: string[]) => void;
  onRename: (habitId: string, name: string) => void;
  onDelete: (habitId: string) => void;
};

function ProgressBar({ label, ratio }: { label: string; ratio: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, ratio)) * 100);

  return (
    <div className="htr-bar">
      <p>
        <span>{label}</span>
        <strong>{pct}%</strong>
      </p>
      <div className="htr-bar-track" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ForgeDashboard({
  view,
  tasksView,
  duePanel,
  today,
  habits,
  checkins,
  draft,
  busy,
  message,
  onDraft,
  onAdd,
  onToggle,
  onReorder,
  onRename,
  onDelete,
}: Props) {
  const weekDays = currentWeekDays(today);
  const weekElapsed = elapsedDays(weekDays, today);
  const monthBands = monthWeekBands(today);
  const monthElapsed = elapsedDays(
    monthBands.flatMap((band) => band.days),
    today,
  );
  const streak = currentStreak(habits, checkins, today);
  const todayRatio = rangeFill(habits, checkins, [today]);
  const weekRatio = rangeFill(habits, checkins, weekElapsed);
  const monthRatio = rangeFill(habits, checkins, monthElapsed);
  const ranked = consistencyBoard(habits, checkins, weekElapsed);
  const [editing, setEditing] = useState(false);
  const isEditing = editing && habits.length > 0;
  const doneToday = habits.filter((habit) =>
    isChecked(checkins, habit.id, today),
  ).length;

  return (
    <>
      {view === "tasks" ? tasksView : (
      <div className="htr-shell">
        <aside className="htr-rail" aria-label="Stats">
          <section className="htr-hud" aria-label="Progress">
            <p className="htr-streak">
              <strong>{streak}</strong>
              <span>{streak === 1 ? "perfect day" : "perfect days in a row"}</span>
            </p>
            <div className="htr-bars">
              <ProgressBar label="Today" ratio={todayRatio} />
              <ProgressBar label="This week" ratio={weekRatio} />
              <ProgressBar label="This month" ratio={monthRatio} />
            </div>
          </section>

          <section className="htr-panel htr-sec-rank">
            <div className="htr-panel-head">
              <h2>Most consistent</h2>
              <p>This week</p>
            </div>
            {ranked.length === 0 ? (
              <p className="htr-empty">Habits you add will rank here.</p>
            ) : (
              <ol className="htr-rank">
                {ranked.map((row) => (
                  <li key={row.habit.id}>
                    <span className="htr-rank-name">{row.habit.name}</span>
                    <span className="htr-rank-bar" aria-hidden="true">
                      <span
                        style={{ width: `${Math.round(row.ratio * 100)}%` }}
                      />
                    </span>
                    <span className="htr-rank-pct">
                      {Math.round(row.ratio * 100)}%
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {duePanel}
        </aside>

        <div className="htr-maincol">
          <section className="htr-panel htr-sec-quests">
            <div className="htr-panel-head">
              <h2>Today</h2>
              <div className="htr-panel-tools">
                <p>
                  {isEditing
                    ? "Drag or use arrows to reorder"
                    : `${doneToday} of ${habits.length} done, +${XP_PER_CHECK} XP each`}
                </p>
                {habits.length > 0 ? (
                  <button
                    className={`htr-edit-toggle ${isEditing ? "is-on" : ""}`}
                    type="button"
                    aria-pressed={isEditing}
                    onClick={() => setEditing((on) => !on)}
                  >
                    {isEditing ? "Done" : "Edit"}
                  </button>
                ) : null}
              </div>
            </div>

            {habits.length === 0 ? (
              <p className="htr-empty">
                Add one habit you will actually keep.
              </p>
            ) : isEditing ? (
              <QuestManager
                habits={habits}
                busy={busy}
                onReorder={onReorder}
                onRename={onRename}
                onDelete={onDelete}
              />
            ) : (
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
                        onClick={() => onToggle(habit.id, today)}
                      >
                        <span className="htr-mark" aria-hidden="true">
                          {on ? <Check size={18} strokeWidth={3} className="pop" /> : null}
                        </span>
                        <span className="htr-name">{habit.name}</span>
                        {run > 0 ? (
                          <span className="htr-streak-chip">{run}-day streak</span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <form className="htr-add" onSubmit={onAdd}>
              <Plus className="htr-ico" aria-hidden="true" />
              <input
                value={draft}
                onChange={(event) => onDraft(event.target.value)}
                placeholder="Add a habit"
                maxLength={40}
                aria-label="New habit"
              />
              <button
                className="htr-btn"
                type="submit"
                disabled={busy || !draft.trim()}
              >
                Add
              </button>
            </form>
          </section>

          {habits.length > 0 ? (
            <section className="htr-panel htr-sec-board">
              <div className="htr-panel-head">
                <h2>{monthLabel(today)}</h2>
                <p className="htr-board-hint">Tap any past day to fix it</p>
              </div>
              <div className="htr-board-wrap">
                <table className="htr-board htr-month-board">
                  <colgroup>
                    <col className="htr-col-habit" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col" className="htr-habit-col">
                        Habit
                      </th>
                      {monthBands.flatMap((band) =>
                        band.days.map((day) => (
                          <th
                            key={day}
                            scope="col"
                            className={day === today ? "is-today" : undefined}
                          >
                            {Number(day.slice(-2))}
                          </th>
                        )),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {habits.map((habit) => (
                      <tr key={habit.id}>
                        <th scope="row" className="htr-habit-col">
                          {habit.name}
                        </th>
                        {monthBands.flatMap((band) =>
                          band.days.map((day) => {
                            const on = isChecked(checkins, habit.id, day);
                            const future = day > today;
                            return (
                              <td key={day}>
                                <button
                                  className={`htr-cell ${on ? "is-on" : ""} ${day === today ? "is-today" : ""}`}
                                  type="button"
                                  disabled={future}
                                  aria-label={`${habit.name} ${day}`}
                                  aria-pressed={on}
                                  onClick={() => onToggle(habit.id, day)}
                                />
                              </td>
                            );
                          }),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      </div>
      )}

      {message ? <p className="htr-meta">{message}</p> : null}
    </>
  );
}
