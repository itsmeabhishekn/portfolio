import { seededRandom } from "@/lib/demo";
import { addDays, monthStart } from "@htracker/lib/dates";
import { DEFAULT_SETTINGS } from "@htracker/lib/schedule";
import type { Checkin, Habit, HabitSettings } from "@htracker/lib/types";

const DEMO_USER = "demo-user";

/** Name, how often the sample user actually does it, and any settings. */
const HABITS: Array<[name: string, hitRate: number, settings?: Partial<HabitSettings>]> = [
  ["Deep work · 2 hours", 0.9, { slot: "day" }],
  ["Gym session", 0.78],
  ["Read 20 pages", 0.72, { slot: "bed", smallest: "One page" }],
  ["One DSA problem", 0.66, { slot: "waking" }],
  ["Sleep by 11:30", 0.6, { slot: "bed" }],
  ["No sugar", 0.55],
];

/**
 * Fixed rather than derived: the real XP counts every check-in ever made,
 * which would put a sample account at an implausible level.
 * 470 XP = level 12 ("Forged"), 30/40 towards the next.
 */
const DEMO_XP = 470;

/** Sample board for /htracker/?demo=1, built relative to `today`. */
export function demoHabitBoard(today: string): { habits: Habit[]; checkins: Checkin[]; xp: number } {
  const random = seededRandom(4_711);
  const created = addDays(today, -120);

  const habits: Habit[] = HABITS.map(([name, , settings], index) => ({
    ...DEFAULT_SETTINGS,
    ...settings,
    id: `demo-habit-${index + 1}`,
    user_id: DEMO_USER,
    name,
    sort_order: index,
    archived: false,
    created_at: `${created}T06:00:00.000Z`,
  }));

  // Same window the real loader fetches: 42 days or the month start, whichever is earlier.
  const from = [addDays(today, -41), monthStart(today)].sort()[0];
  const checkins: Checkin[] = [];
  for (let day = from; day <= today; day = addDays(day, 1)) {
    const back = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
    habits.forEach((habit, index) => {
      const rate = HABITS[index][1];
      const done =
        back === 0
          ? index < 3 // today: half done, so there is something left to do
          : back <= 4
            ? true // the last four days were perfect: a live streak of 4
            : random() < rate;
      if (done) {
        checkins.push({ habit_id: habit.id, day, user_id: DEMO_USER, status: "done", created_at: `${day}T07:00:00.000Z` });
      }
    });
  }

  return { habits, checkins, xp: DEMO_XP };
}
