import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@htracker/lib/dates";
import { DEFAULT_SETTINGS } from "@htracker/lib/schedule";
import { XP_PER_CHECK } from "@htracker/lib/stats";
import type { Checkin, Habit } from "@htracker/lib/types";

// Also bundled into supabase/functions/habit-widget, so no browser APIs here.

/** Enough history for a year-long streak. */
const HISTORY_DAYS = 372;
/** Supabase returns at most this many rows per request. */
const PAGE_ROWS = 1000;

async function fetchCheckins(supabase: SupabaseClient, userId: string, today: string) {
  const rows: Checkin[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("checkins")
      .select("*")
      .eq("user_id", userId)
      .gte("day", addDays(today, -HISTORY_DAYS))
      .lte("day", today)
      .order("day")
      .order("habit_id")
      .range(rows.length, rows.length + PAGE_ROWS - 1);
    if (error) return { data: rows, error };
    rows.push(...(data as Checkin[]).map((row) => ({ ...row, day: String(row.day).slice(0, 10) })));
    if (data.length < PAGE_ROWS) return { data: rows, error: null };
  }
}

/** One user's habits, check-ins up to `today` and XP. `error` is "" when all of it loaded. */
export async function fetchBoard(supabase: SupabaseClient, userId: string, today: string) {
  const [habits, checkins, done] = await Promise.all([
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    fetchCheckins(supabase, userId, today),
    supabase
      .from("checkins")
      .select("habit_id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "done"),
  ]);

  const failed = habits.error ?? checkins.error ?? done.error;
  const rows = (habits.data ?? []).map((row) => ({ ...DEFAULT_SETTINGS, ...row }) as Habit);
  return {
    error: failed ? failed.message || "Could not load." : "",
    habits: rows.filter((habit) => !habit.archived),
    paused: rows.filter((habit) => habit.archived),
    checkins: checkins.data,
    xp: (done.count ?? 0) * XP_PER_CHECK,
  };
}
