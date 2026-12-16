"use client";

import { Minus, Plus, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  currentWeekDays,
  elapsedDays,
  monthLabel,
  monthWeekBands,
  parseDay,
} from "@htracker/lib/dates";
import {
  consistencyBoard,
  currentStreak,
  isChecked,
  isOpen,
  rangeFill,
  statusOf,
  XP_PER_CHECK,
} from "@htracker/lib/stats";
import type { Checkin, CheckinStatus, Habit, HabitSettings } from "@htracker/lib/types";
import type { DashboardView } from "@htracker/lib/view-pref";
import { isScheduled, scheduleLabel } from "@htracker/lib/schedule";
import { HabitSettingsDialog } from "@htracker/components/HabitSettingsDialog";
import { QuestManager } from "@htracker/components/QuestManager";
import { TodayHabits } from "@htracker/components/TodayHabits";

type Props = {
  view: DashboardView;
  /** The Tasks view, shown in place of the habit board. */
  tasksView: ReactNode;
  /** Rail panel on the habits view listing tasks due today. */
  duePanel: ReactNode;
  /** The habit day, which can lag the calendar day until noon. */
  today: string;
  calendarDay: string;
  habits: Habit[];
  paused: Habit[];
  /** Check-ins kept on this device because the last save did not get through. */
  waiting: number;
  checkins: Checkin[];
  draft: string;
  busy: boolean;
  message: string;
  onDraft: (value: string) => void;
  onAdd: (event: FormEvent) => void;
  onMark: (habitId: string, day: string, status: CheckinStatus | null) => void;
  onPause: (habitId: string, archived: boolean) => void;
  onReorder: (orderedIds: string[]) => void;
  onSave: (habitId: string, settings: HabitSettings) => Promise<string | null>;
  onDelete: (habitId: string) => void;
};

const CELL_CLASS: Record<CheckinStatus, string> = {
  done: "is-on",
  slipped: "is-slipped",
  skipped: "is-skipped",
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
  calendarDay,
  habits,
  paused,
  waiting,
  checkins,
  draft,
  busy,
  message,
  onDraft,
  onAdd,
  onMark,
  onPause,
  onReorder,
  onSave,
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
  const canEdit = habits.length + paused.length > 0;
  const isEditing = editing && canEdit;
  const doneToday = habits.filter((habit) =>
    isChecked(checkins, habit.id, today),
  ).length;
  const openToday = habits.filter((habit) => isOpen(habit, checkins, today)).length;
  const closedToday = habits.filter((habit) => statusOf(checkins, habit.id, today)).length;
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const settingsHabit = habits.find((habit) => habit.id === settingsId);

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
                      {row.possible === 0 ? "–" : `${Math.round(row.ratio * 100)}%`}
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
                    ? "Tap a name for its settings"
                    : `${doneToday} of ${openToday + closedToday} done, +${XP_PER_CHECK} XP each`}
                </p>
                {canEdit ? (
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

            {today !== calendarDay ? (
              <p className="htr-meta">
                Still{" "}
                {parseDay(today).toLocaleDateString("en-IN", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
                , until noon.
              </p>
            ) : null}

            {waiting > 0 ? (
              <p className="htr-waiting" role="status">
                {waiting === 1 ? "1 check-in is" : `${waiting} check-ins are`} saved on this
                device and will sync when the connection is back.
              </p>
            ) : null}

            {habits.length === 0 && !isEditing ? (
              <p className="htr-empty">
                Add one habit you will actually keep.
              </p>
            ) : isEditing ? (
              <QuestManager
                habits={habits}
                paused={paused}
                busy={busy}
                onReorder={onReorder}
                onOpen={setSettingsId}
                onPause={onPause}
              />
            ) : (
              <TodayHabits
                today={today}
                habits={habits}
                checkins={checkins}
                busy={busy}
                onMark={onMark}
                onChange={setSettingsId}
                onPause={onPause}
              />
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
                          {habit.days || habit.per_week ? (
                            <span className="htr-sched">{scheduleLabel(habit)}</span>
                          ) : null}
                        </th>
                        {monthBands.flatMap((band) =>
                          band.days.map((day) => {
                            const status = statusOf(checkins, habit.id, day);
                            const future = day > today;
                            return (
                              <td key={day}>
                                <button
                                  className={`htr-cell ${status ? CELL_CLASS[status] : isScheduled(habit, day) ? "" : "is-off"} ${day === today ? "is-today" : ""}`}
                                  type="button"
                                  disabled={future}
                                  aria-label={`${habit.name} ${day}${status && status !== "done" ? `, ${status}` : ""}`}
                                  aria-pressed={status === "done"}
                                  onClick={() => onMark(habit.id, day, status === "done" ? null : "done")}
                                >
                                  {status === "slipped" ? <X aria-hidden="true" /> : null}
                                  {status === "skipped" ? <Minus aria-hidden="true" /> : null}
                                </button>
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

      {settingsHabit ? (
        <HabitSettingsDialog
          key={settingsHabit.id}
          habit={settingsHabit}
          busy={busy}
          onSave={(settings) => onSave(settingsHabit.id, settings)}
          onPause={() => {
            setSettingsId(null);
            onPause(settingsHabit.id, true);
          }}
          onDelete={() => {
            setSettingsId(null);
            onDelete(settingsHabit.id);
          }}
          onClose={() => setSettingsId(null)}
        />
      ) : null}

      {message ? <p className="htr-meta">{message}</p> : null}
    </>
  );
}
