export type Habit = {
  id: string;
  user_id: string;
  name: string;
  sort_order: number;
  archived: boolean;
  created_at: string;
};

export type Checkin = {
  habit_id: string;
  day: string;
  user_id: string;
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
