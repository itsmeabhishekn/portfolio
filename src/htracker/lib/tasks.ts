import { addDays, parseDay } from "@htracker/lib/dates";
import type { Task } from "@htracker/lib/types";

/** Pseudo list id for the cross-list "Starred" view. */
export const STARRED_VIEW = "starred";

export const TASK_TITLE_MAX = 200;
export const LIST_NAME_MAX = 40;

const bySortOrder = (a: Task, b: Task) =>
  a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at);

const byCompletedDesc = (a: Task, b: Task) =>
  (b.completed_at ?? "").localeCompare(a.completed_at ?? "");

/** Open top-level tasks of a list, in manual order. */
export function openTasks(tasks: Task[], listId: string): Task[] {
  return tasks
    .filter((t) => t.list_id === listId && !t.parent_id && !t.completed_at)
    .sort(bySortOrder);
}

/** Open starred top-level tasks across every list, soonest due first. */
export function starredTasks(tasks: Task[]): Task[] {
  return tasks
    .filter((t) => t.starred && !t.parent_id && !t.completed_at)
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || bySortOrder(a, b));
}

/** Open subtasks of a task, in manual order. */
export function openSubtasks(tasks: Task[], parentId: string): Task[] {
  return tasks.filter((t) => t.parent_id === parentId && !t.completed_at).sort(bySortOrder);
}

/** Every completed task of a list (subtasks included), most recent first. */
export function completedTasks(tasks: Task[], listId: string): Task[] {
  return tasks.filter((t) => t.list_id === listId && t.completed_at).sort(byCompletedDesc);
}

/** Open tasks (subtasks included) due today or earlier, oldest first. */
export function dueTasks(tasks: Task[], today: string): Task[] {
  return tasks
    .filter((t) => !t.completed_at && t.due && t.due <= today)
    .sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "") || bySortOrder(a, b));
}

/**
 * What the habits view keeps in sight: everything due today or overdue, then
 * starred tasks that are not due yet (no date, or a later one).
 */
export function railTasks(tasks: Task[], today: string): Task[] {
  const due = dueTasks(tasks, today);
  const later = starredTasks(tasks).filter((t) => !t.due || t.due > today);
  return [...due, ...later];
}

/** Badge for the Tasks tab: open tasks due today or earlier. */
export function dueSummary(tasks: Task[], today: string): { count: number; overdue: boolean } {
  const due = dueTasks(tasks, today);
  return { count: due.length, overdue: due.some((t) => t.due! < today) };
}

export type DueTone ="overdue" | "today" | "soon" | "later";

export function dueLabel(due: string, today: string): { text: string; tone: DueTone } {
  const short = (day: string, withWeekday: boolean) =>
    parseDay(day).toLocaleDateString("en-IN", {
      ...(withWeekday ? { weekday: "short" as const } : {}),
      day: "numeric",
      month: "short",
      ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" as const } : {}),
    });

  if (due < today) {
    const yesterday = addDays(today, -1);
    return { text: due === yesterday ? "Yesterday" : short(due, false), tone: "overdue" };
  }
  if (due === today) return { text: "Today", tone: "today" };
  if (due === addDays(today, 1)) return { text: "Tomorrow", tone: "soon" };
  if (due <= addDays(today, 6)) return { text: short(due, true), tone: "soon" };
  return { text: short(due, true), tone: "later" };
}

/** Sort order that puts a new top-level task first, as Google Tasks does. */
export function topOrder(siblings: Task[]): number {
  return siblings.reduce((min, t) => Math.min(min, t.sort_order - 1), 0);
}

/** Sort order that puts a new subtask last. */
export function bottomOrder(siblings: Task[]): number {
  return siblings.reduce((max, t) => Math.max(max, t.sort_order + 1), 0);
}

export function newId(): string {
  return crypto.randomUUID();
}
