import { addDays, currentWeekDays, habitDay, lastSevenDays, weekMonday } from "@htracker/lib/dates";
import { isoWeekday, isScheduled } from "@htracker/lib/schedule";
import type { Checkin, CheckinStatus, Habit } from "@htracker/lib/types";

export const XP_PER_CHECK = 10;
export const XP_PER_LEVEL = 40;

/** "Can't today" uses per habit per week (Monday to Sunday). */
export const SKIPS_PER_WEEK = 2;
/** At most this many at-risk chips at once, so they keep their weight. */
export const MAX_AT_RISK = 2;
/** Days without the habit before it needs a rethink, not a nudge. */
export const STALLED_DAYS = 7;
/** The same for habits that are not daily, which need longer to show a pattern. */
const STALLED_DAYS_LOOSE = 14;
/** How far back streaks are followed. */
const MAX_DAYS_BACK = 366;

export function levelFromXp(xp: number) {
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const into = xp % XP_PER_LEVEL;

  return {
    level,
    into,
    need: XP_PER_LEVEL,
    pct: Math.min(100, (into / XP_PER_LEVEL) * 100),
  };
}

export function rankForLevel(level: number) {
  if (level >= 20) return "Mythic";
  if (level >= 12) return "Forged";
  if (level >= 8) return "Keeper";
  if (level >= 4) return "Apprentice";
  return "Novice";
}

/** One lookup table per check-in list; the lists are never changed in place. */
const indexes = new WeakMap<Checkin[], Map<string, CheckinStatus>>();

export function statusOf(
  checkins: Checkin[],
  habitId: string,
  day: string,
): CheckinStatus | null {
  let index = indexes.get(checkins);
  if (!index) {
    index = new Map(checkins.map((row) => [`${row.habit_id}|${row.day}`, row.status]));
    indexes.set(checkins, index);
  }
  return index.get(`${habitId}|${day}`) ?? null;
}

/** Done that day. A slipped or skipped day is closed, but not checked. */
export function isChecked(checkins: Checkin[], habitId: string, day: string) {
  return statusOf(checkins, habitId, day) === "done";
}

const addedOn = (habit: Habit) => habitDay(new Date(habit.created_at));

/** Days done in the Monday to Sunday week that holds `day`. */
export function doneInWeek(habit: Habit, checkins: Checkin[], day: string) {
  return currentWeekDays(day).filter((other) => isChecked(checkins, habit.id, other)).length;
}

/** Where a "times a week" habit stands on `day`; null for other habits. */
export function weekProgress(habit: Habit, checkins: Checkin[], day: string) {
  if (habit.per_week === null) return null;
  const done = doneInWeek(habit, checkins, day);
  return {
    done,
    target: habit.per_week,
    toGo: Math.max(0, habit.per_week - done),
    /** Today included. */
    daysLeft: 8 - isoWeekday(day),
  };
}

/** Whether the habit still asks for something on `day`. */
export function isOpen(habit: Habit, checkins: Checkin[], day: string) {
  return (
    statusOf(checkins, habit.id, day) === null &&
    isScheduled(habit, day) &&
    weekProgress(habit, checkins, day)?.toGo !== 0
  );
}

/**
 * Whether leaving `day` undone is a miss. A "times a week" habit only misses a
 * day once the days after it are too few to reach the target, so a week never
 * holds more misses than the times it fell short.
 */
function isRequired(habit: Habit, checkins: Checkin[], day: string) {
  if (habit.per_week === null) return isScheduled(habit, day);
  // The week it was added in may have been too short to reach the target.
  const monday = weekMonday(day);
  if (monday < addedOn(habit)) return false;
  let possible = 7 - isoWeekday(day);
  for (let other = monday; other < day; other = addDays(other, 1)) {
    if (isChecked(checkins, habit.id, other)) possible += 1;
  }
  return possible < habit.per_week;
}

/** Days done out of the days that counted: those done, and those missed. */
export function habitFill(habit: Habit, checkins: Checkin[], days: string[]) {
  let done = 0;
  let possible = 0;
  for (const day of days) {
    const status = statusOf(checkins, habit.id, day);
    if (status === "done") {
      done += 1;
      possible += 1;
    } else if (
      (status !== "skipped" || habit.per_week !== null) &&
      isRequired(habit, checkins, day)
    ) {
      possible += 1;
    }
  }
  return { done, possible, ratio: possible === 0 ? 0 : done / possible };
}

function fillOf(habits: Habit[], checkins: Checkin[], days: string[]) {
  let done = 0;
  let possible = 0;
  for (const habit of habits) {
    const fill = habitFill(habit, checkins, days);
    done += fill.done;
    possible += fill.possible;
  }
  return { done, possible };
}

export function rangeFill(habits: Habit[], checkins: Checkin[], days: string[]) {
  const { done, possible } = fillOf(habits, checkins, days);
  return possible === 0 ? 0 : done / possible;
}

/** Perfect days in a row. A day that asked for nothing is passed over. */
export function currentStreak(habits: Habit[], checkins: Checkin[], today: string) {
  // Today can no longer be perfect, so the run is already over.
  const lost = habits.some(
    (habit) =>
      statusOf(checkins, habit.id, today) === "slipped" && isRequired(habit, checkins, today),
  );
  if (lost) return 0;

  let streak = 0;
  for (let back = 0; back <= MAX_DAYS_BACK; back += 1) {
    const { done, possible } = fillOf(habits, checkins, [addDays(today, -back)]);
    if (possible > 0 && done === possible) streak += 1;
    // Today may still be finished, so it does not end the run.
    else if (possible > 0 && back > 0) break;
  }
  return streak;
}

/**
 * Scheduled days done in a row, or for a "times a week" habit, weeks in a row
 * that reached the target. Off days and skipped days neither add nor end it.
 */
export function habitStreak(habit: Habit, checkins: Checkin[], today: string) {
  let streak = 0;

  if (habit.per_week !== null) {
    for (let back = 0; back <= MAX_DAYS_BACK; back += 7) {
      if (doneInWeek(habit, checkins, addDays(today, -back)) >= habit.per_week) streak += 1;
      else if (back > 0) break;
    }
    return streak;
  }

  for (let back = 0; back <= MAX_DAYS_BACK; back += 1) {
    const day = addDays(today, -back);
    if (!isScheduled(habit, day)) continue;
    const status = statusOf(checkins, habit.id, day);
    if (status === "done") streak += 1;
    else if (status === "slipped" || (status === null && back > 0)) break;
  }
  return streak;
}

/** "3-day streak" or "2-week streak"; empty without one. */
export function streakLabel(habit: Habit, checkins: Checkin[], today: string) {
  const run = habitStreak(habit, checkins, today);
  return run > 0 ? `${run}-${habit.per_week === null ? "day" : "week"} streak` : "";
}

/** Days done out of the last seven, today included. */
export function doneInLastWeek(habitId: string, checkins: Checkin[], today: string) {
  return lastSevenDays(today).filter((day) => isChecked(checkins, habitId, day)).length;
}

/** "Can't today" left this week; a habit on few days gets fewer, so it cannot skip them all. */
export function skipsLeft(habit: Habit, checkins: Checkin[], day: string) {
  const used = currentWeekDays(day).filter(
    (other) => other !== day && statusOf(checkins, habit.id, other) === "skipped",
  ).length;
  const cap = habit.days
    ? Math.min(SKIPS_PER_WEEK, Math.max(1, habit.days.length - 1))
    : SKIPS_PER_WEEK;
  return Math.max(0, cap - used);
}

/**
 * Scheduled days missed in a row up to yesterday, counted from the day the
 * habit was added and within the last two weeks. Skipped days are not misses.
 */
function missedRun(habit: Habit, checkins: Checkin[], today: string) {
  const added = addedOn(habit);
  let missed = 0;
  for (let back = 1; back <= STALLED_DAYS_LOOSE; back += 1) {
    const day = addDays(today, -back);
    if (day < added) break;
    const status = statusOf(checkins, habit.id, day);
    if (status === "done") break;
    if (status !== "skipped" && isScheduled(habit, day)) missed += 1;
  }
  return missed;
}

/** How long a habit has gone undone, once that is long enough to rethink it; else 0. */
export function stalledFor(habit: Habit, checkins: Checkin[], today: string) {
  const missed = missedRun(habit, checkins, today);
  if (habit.days === null && habit.per_week === null) {
    return missed >= STALLED_DAYS ? STALLED_DAYS : 0;
  }
  const from = addDays(today, -STALLED_DAYS_LOOSE);
  if (missed === 0 || addedOn(habit) > from) return 0;
  for (let day = from; day <= today; day = addDays(day, 1)) {
    if (isChecked(checkins, habit.id, day)) return 0;
  }
  return STALLED_DAYS_LOOSE;
}

/**
 * Open habits to rescue today, mapped to what their chip says: a weekly target
 * that now needs every day left, then habits missed on their last scheduled
 * day, the freshest miss and the stronger last week first.
 */
export function atRiskNotes(
  habits: Habit[],
  checkins: Checkin[],
  today: string,
): Map<string, string> {
  const rows: Array<{ id: string; note: string; missed: number; week: number }> = [];

  for (const habit of habits) {
    if (!isOpen(habit, checkins, today) || stalledFor(habit, checkins, today) > 0) continue;
    const week = doneInLastWeek(habit.id, checkins, today);
    const progress = weekProgress(habit, checkins, today);

    if (progress) {
      if (progress.toGo === progress.daysLeft) {
        const days = progress.daysLeft === 1 ? "last day" : `${progress.daysLeft} days left`;
        rows.push({ id: habit.id, note: `${progress.toGo} to go, ${days}`, missed: 0, week });
      }
      continue;
    }

    let last = addDays(today, -1);
    while (!isScheduled(habit, last)) last = addDays(last, -1);
    const missed = missedRun(habit, checkins, today);
    if (missed > 0 && statusOf(checkins, habit.id, last) !== "skipped") {
      rows.push({ id: habit.id, note: "Don’t miss twice", missed, week });
    }
  }

  rows.sort((a, b) => a.missed - b.missed || b.week - a.week);
  return new Map(rows.slice(0, MAX_AT_RISK).map((row) => [row.id, row.note]));
}

export function consistencyBoard(habits: Habit[], checkins: Checkin[], days: string[]) {
  return habits
    .map((habit) => ({ habit, ...habitFill(habit, checkins, days) }))
    .sort(
      (a, b) =>
        Number(b.possible > 0) - Number(a.possible > 0) || b.ratio - a.ratio || b.done - a.done,
    );
}

/** Habits done today, out of those today asks for or already closed. */
export function dayCounts(habits: Habit[], checkins: Checkin[], today: string) {
  const left = habits.filter((habit) => isOpen(habit, checkins, today)).length;
  const closed = habits.filter((habit) => statusOf(checkins, habit.id, today)).length;
  const done = habits.filter((habit) => isChecked(checkins, habit.id, today)).length;
  return { done, left, total: left + closed };
}

/** Everything the iPhone widget shows (ios-widget/). Numbers only, so no habit name leaves the site. */
export function daySummary(habits: Habit[], checkins: Checkin[], today: string, xp: number) {
  const level = levelFromXp(xp);
  return {
    ...dayCounts(habits, checkins, today),
    atRisk: atRiskNotes(habits, checkins, today).size,
    level: level.level,
    xp: level.into,
    xpGoal: level.need,
    perfectDays: currentStreak(habits, checkins, today),
    day: today,
    /** Share done on each of the last 28 days, today at the end. */
    history: Array.from({ length: 28 }, (_, i) =>
      Number(rangeFill(habits, checkins, [addDays(today, i - 27)]).toFixed(2)),
    ),
  };
}
