export type HabitSlot = "waking" | "day" | "bed" | "any";

/** What the settings panel edits. Every day when `days` and `per_week` are null. */
export type HabitSettings = {
  name: string;
  /** ISO weekdays it is due on (1 = Monday), one to six of them. */
  days: number[] | null;
  /** Times a week on any days, 1 to 6. Never set together with `days`. */
  per_week: number | null;
  slot: HabitSlot;
  /** The version that still counts on a bad day, or "". */
  smallest: string;
};

export type Habit = HabitSettings & {
  id: string;
  user_id: string;
  sort_order: number;
  archived: boolean;
  created_at: string;
};

/**
 * How a day was closed for a habit. No row at all means it is still open, or
 * was missed. Only "done" earns XP; "slipped" ends a streak, "skipped" pauses it.
 */
export type CheckinStatus = "done" | "slipped" | "skipped";

export type Checkin = {
  habit_id: string;
  day: string;
  user_id: string;
  status: CheckinStatus;
  created_at: string;
};

export type TaskList = {
  id: string;
  user_id: string;
  name: string;
  sort_order: number;
  created_at: string;
};

export type Task = {
  id: string;
  user_id: string;
  list_id: string;
  /** Set for a subtask (one level only). */
  parent_id: string | null;
  title: string;
  notes: string;
  /** Local calendar day, YYYY-MM-DD. */
  due: string | null;
  starred: boolean;
  completed_at: string | null;
  sort_order: number;
  created_at: string;
};
