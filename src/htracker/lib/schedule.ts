import { parseDay } from "@htracker/lib/dates";
import type { Habit, HabitSettings, HabitSlot } from "@htracker/lib/types";

export const DEFAULT_SETTINGS: Omit<HabitSettings, "name"> = {
  days: null,
  per_week: null,
  slot: "any",
  smallest: "",
};

/** In the order a day is lived. */
export const SLOTS: Array<{ slot: HabitSlot; label: string }> = [
  { slot: "waking", label: "After waking" },
  { slot: "day", label: "During the day" },
  { slot: "bed", label: "Before bed" },
  { slot: "any", label: "Any time" },
];

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(day: string): number {
  return parseDay(day).getDay() || 7;
}

/** False on the off days of a habit with set days. */
export function isScheduled(habit: Habit, day: string): boolean {
  return habit.days === null || habit.days.includes(isoWeekday(day));
}

export function scheduleLabel({ days, per_week }: Pick<Habit, "days" | "per_week">): string {
  if (days) {
    return [...days]
      .sort((a, b) => a - b)
      .map((day) => WEEKDAYS[day - 1])
      .join(", ");
  }
  return per_week ? `${per_week}x a week` : "Every day";
}
