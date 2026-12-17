"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { demoTaskBoard } from "@htracker/lib/demo-tasks";
import { bottomOrder, newId, openSubtasks, openTasks, topOrder } from "@htracker/lib/tasks";
import type { Task, TaskList } from "@htracker/lib/types";

type Board = { owner: string; lists: TaskList[]; tasks: Task[] };
type Result = { error: { message: string } | null };

export type TaskActions = {
  addList: (name: string) => string | null;
  renameList: (listId: string, name: string) => void;
  deleteList: (listId: string) => void;
  addTask: (
    listId: string,
    title: string,
    options?: { parentId?: string; starred?: boolean; due?: string | null },
  ) => void;
  updateTask: (taskId: string, patch: Partial<Pick<Task, "title" | "notes" | "due" | "starred">>) => void;
  setCompleted: (taskId: string, done: boolean) => void;
  deleteTask: (taskId: string) => void;
  moveToList: (taskId: string, listId: string) => void;
  reorder: (listId: string, orderedIds: string[]) => void;
  clearCompleted: (listId: string) => void;
};

const EMPTY: Board = { owner: "", lists: [], tasks: [] };

/**
 * Lists and tasks for the signed-in user. Every change lands in local state at
 * once and is written in the background; a failed write reports and reloads.
 * In demo mode the board is sample data and every change is refused by `guard`.
 */
export function useTasks({
  supabase,
  userId,
  demo,
  today,
  guard,
  report,
}: {
  supabase: SupabaseClient | null;
  userId: string | null;
  demo: boolean;
  today: string;
  /** Returns true (and explains) when a write must be refused. */
  guard: () => boolean;
  report: (message: string) => void;
}) {
  const [board, setBoard] = useState<Board>(EMPTY);
  const boardRef = useRef<Board>(EMPTY);
  /** The account loaded last, so a slow answer for an earlier one is dropped. */
  const loadingFor = useRef("");

  const commit = useCallback((next: Board) => {
    boardRef.current = next;
    setBoard(next);
  }, []);

  const load = useCallback(
    async (owner: string) => {
      if (!supabase) return;
      loadingFor.current = owner;
      const [{ data: listRows, error: listError }, { data: taskRows, error: taskError }] =
        await Promise.all([
          supabase.from("task_lists").select("*").eq("user_id", owner).order("sort_order"),
          supabase.from("tasks").select("*").eq("user_id", owner),
        ]);
      if (loadingFor.current !== owner) return;
      if (listError || taskError) {
        report(listError?.message ?? taskError?.message ?? "Could not load tasks.");
        return;
      }

      let lists = (listRows ?? []) as TaskList[];
      if (lists.length === 0) {
        // First visit: start with a default list, like Google Tasks does.
        const first: TaskList = {
          id: newId(),
          user_id: owner,
          name: "My Tasks",
          sort_order: 0,
          created_at: new Date().toISOString(),
        };
        const { error } = await supabase.from("task_lists").insert(first);
        if (error) {
          report(error.message);
          return;
        }
        lists = [first];
      }

      const tasks = ((taskRows ?? []) as Task[]).map((t) => ({
        ...t,
        due: t.due ? String(t.due).slice(0, 10) : null,
      }));
      if (loadingFor.current === owner) commit({ owner, lists, tasks });
    },
    [commit, report, supabase],
  );

  const demoBoard = useMemo(() => (demo ? demoTaskBoard(today) : null), [demo, today]);
  const live = !demo && userId && board.owner === userId ? board : null;
  const view = demoBoard ?? live ?? EMPTY;

  /** Current board and user, or null when this write must not happen. */
  function writable(): { b: Board; uid: string; db: SupabaseClient } | null {
    if (guard()) return null;
    const b = boardRef.current;
    if (!supabase || !userId || b.owner !== userId) return null;
    return { b, uid: userId, db: supabase };
  }

  async function persist(uid: string, ops: PromiseLike<Result>[]) {
    const results = await Promise.all(ops);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      report(failed.error.message);
      await load(uid);
    }
  }

  function patchTasks(b: Board, ids: Set<string>, patch: Partial<Task>): Board {
    return { ...b, tasks: b.tasks.map((t) => (ids.has(t.id) ? { ...t, ...patch } : t)) };
  }

  const actions: TaskActions = {
    addList(name) {
      const w = writable();
      const trimmed = name.trim();
      if (!w || !trimmed) return null;
      const list: TaskList = {
        id: newId(),
        user_id: w.uid,
        name: trimmed,
        sort_order: w.b.lists.reduce((max, l) => Math.max(max, l.sort_order + 1), 0),
        created_at: new Date().toISOString(),
      };
      commit({ ...w.b, lists: [...w.b.lists, list] });
      void persist(w.uid, [w.db.from("task_lists").insert(list)]);
      return list.id;
    },

    renameList(listId, name) {
      const w = writable();
      const trimmed = name.trim();
      if (!w || !trimmed) return;
      commit({ ...w.b, lists: w.b.lists.map((l) => (l.id === listId ? { ...l, name: trimmed } : l)) });
      void persist(w.uid, [
        w.db.from("task_lists").update({ name: trimmed }).eq("id", listId).eq("user_id", w.uid),
      ]);
    },

    deleteList(listId) {
      const w = writable();
      if (!w || w.b.lists.length <= 1) return;
      commit({
        ...w.b,
        lists: w.b.lists.filter((l) => l.id !== listId),
        tasks: w.b.tasks.filter((t) => t.list_id !== listId),
      });
      // Tasks go with the list (on delete cascade).
      void persist(w.uid, [w.db.from("task_lists").delete().eq("id", listId).eq("user_id", w.uid)]);
    },

    addTask(listId, title, options = {}) {
      const w = writable();
      const trimmed = title.trim();
      if (!w || !trimmed) return;
      const parentId = options.parentId ?? null;
      const sort_order = parentId
        ? bottomOrder(w.b.tasks.filter((t) => t.parent_id === parentId))
        : topOrder(openTasks(w.b.tasks, listId));
      const task: Task = {
        id: newId(),
        user_id: w.uid,
        list_id: listId,
        parent_id: parentId,
        title: trimmed,
        notes: "",
        due: options.due ?? null,
        starred: options.starred ?? false,
        completed_at: null,
        sort_order,
        created_at: new Date().toISOString(),
      };
      let next: Board = { ...w.b, tasks: [...w.b.tasks, task] };
      const ops: PromiseLike<Result>[] = [];
      // A new open subtask reopens a completed parent, so it stays visible.
      const parent = parentId ? w.b.tasks.find((t) => t.id === parentId) : null;
      if (parent?.completed_at) {
        next = patchTasks(next, new Set([parent.id]), { completed_at: null });
        ops.push(w.db.from("tasks").update({ completed_at: null }).eq("id", parent.id).eq("user_id", w.uid));
      }
      commit(next);
      // Insert first so the parent reopen never races the row it explains.
      void persist(w.uid, [w.db.from("tasks").insert(task), ...ops]);
    },

    updateTask(taskId, patch) {
      const w = writable();
      if (!w) return;
      const clean = { ...patch };
      if (clean.title !== undefined) {
        clean.title = clean.title.trim();
        if (!clean.title) return;
      }
      commit(patchTasks(w.b, new Set([taskId]), clean));
      void persist(w.uid, [w.db.from("tasks").update(clean).eq("id", taskId).eq("user_id", w.uid)]);
    },

    setCompleted(taskId, done) {
      const w = writable();
      if (!w) return;
      const task = w.b.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const ids = new Set([taskId]);
      if (done && !task.parent_id) {
        // Completing a task completes its open subtasks with it.
        for (const sub of openSubtasks(w.b.tasks, taskId)) ids.add(sub.id);
      }
      if (!done && task.parent_id) {
        // Reopening a subtask reopens its parent, or it would be hidden.
        const parent = w.b.tasks.find((t) => t.id === task.parent_id);
        if (parent?.completed_at) ids.add(parent.id);
      }
      const completed_at = done ? new Date().toISOString() : null;
      commit(patchTasks(w.b, ids, { completed_at }));
      void persist(w.uid, [
        w.db.from("tasks").update({ completed_at }).in("id", [...ids]).eq("user_id", w.uid),
      ]);
    },

    deleteTask(taskId) {
      const w = writable();
      if (!w) return;
      commit({ ...w.b, tasks: w.b.tasks.filter((t) => t.id !== taskId && t.parent_id !== taskId) });
      void persist(w.uid, [w.db.from("tasks").delete().eq("id", taskId).eq("user_id", w.uid)]);
    },

    moveToList(taskId, listId) {
      const w = writable();
      const task = w?.b.tasks.find((t) => t.id === taskId);
      if (!w || !task || task.parent_id || task.list_id === listId) return;
      const sort_order = topOrder(openTasks(w.b.tasks, listId));
      const ids = new Set(w.b.tasks.filter((t) => t.parent_id === taskId).map((t) => t.id));
      let next = patchTasks(w.b, ids, { list_id: listId });
      next = patchTasks(next, new Set([taskId]), { list_id: listId, sort_order });
      commit(next);
      void persist(w.uid, [
        w.db.from("tasks").update({ list_id: listId, sort_order }).eq("id", taskId).eq("user_id", w.uid),
        w.db.from("tasks").update({ list_id: listId }).eq("parent_id", taskId).eq("user_id", w.uid),
      ]);
    },

    reorder(listId, orderedIds) {
      const w = writable();
      if (!w) return;
      const current = new Map(openTasks(w.b.tasks, listId).map((t) => [t.id, t.sort_order]));
      const changed = orderedIds
        .map((id, index) => ({ id, sort_order: index }))
        .filter(({ id, sort_order }) => current.has(id) && current.get(id) !== sort_order);
      if (changed.length === 0) return;
      const order = new Map(changed.map((c) => [c.id, c.sort_order]));
      commit({
        ...w.b,
        tasks: w.b.tasks.map((t) => (order.has(t.id) ? { ...t, sort_order: order.get(t.id)! } : t)),
      });
      void persist(
        w.uid,
        changed.map((c) =>
          w.db.from("tasks").update({ sort_order: c.sort_order }).eq("id", c.id).eq("user_id", w.uid),
        ),
      );
    },

    clearCompleted(listId) {
      const w = writable();
      if (!w) return;
      const doomed = new Set(
        w.b.tasks.filter((t) => t.list_id === listId && t.completed_at).map((t) => t.id),
      );
      if (doomed.size === 0) return;
      commit({ ...w.b, tasks: w.b.tasks.filter((t) => !doomed.has(t.id)) });
      void persist(w.uid, [
        w.db.from("tasks").delete().in("id", [...doomed]).eq("user_id", w.uid),
      ]);
    },
  };

  return { lists: view.lists, tasks: view.tasks, loaded: Boolean(demoBoard ?? live), load, actions };
}
