"use client";

import { Check, Star } from "lucide-react";
import { dueLabel, railTasks } from "@htracker/lib/tasks";
import type { TaskActions } from "@htracker/lib/useTasks";
import type { Task, TaskList } from "@htracker/lib/types";

const SHOWN = 8;

/**
 * Habits-view rail panel: tasks due today or overdue, then starred tasks that
 * are not due yet. Each can be ticked off in place.
 */
export function DueTasksPanel({
  today,
  lists,
  tasks,
  actions,
  onOpenTasks,
}: {
  today: string;
  lists: TaskList[];
  tasks: Task[];
  actions: TaskActions;
  onOpenTasks: () => void;
}) {
  const shown = railTasks(tasks, today);
  const listName = new Map(lists.map((l) => [l.id, l.name]));

  return (
    <section className="htr-panel htr-sec-due" aria-label="Tasks due and starred">
      <div className="htr-panel-head">
        <h2>Due &amp; starred</h2>
        <button type="button" className="htr-edit-toggle" onClick={onOpenTasks}>
          All tasks
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="htr-empty">Nothing due or starred.</p>
      ) : (
        <ul className="htr-tdue">
          {shown.slice(0, SHOWN).map((task) => {
            const due = task.due ? dueLabel(task.due, today) : null;
            return (
              <li key={task.id} className="htr-trow">
                <button
                  type="button"
                  className="htr-tcheck"
                  aria-label={`Mark “${task.title}” done`}
                  onClick={() => actions.setCompleted(task.id, true)}
                >
                  <Check className="htr-ico" aria-hidden="true" />
                </button>
                <span className="htr-tbody">
                  <span className="htr-ttitle">{task.title}</span>
                  <span className="htr-tmeta">
                    {due ? <span className={`htr-due is-${due.tone}`}>{due.text}</span> : null}
                    <span>{listName.get(task.list_id)}</span>
                  </span>
                </span>
                {task.starred ? (
                  <Star className="htr-ico htr-tdue-star" aria-label="Starred" />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {shown.length > SHOWN ? (
        <p className="htr-empty">+{shown.length - SHOWN} more in Tasks</p>
      ) : null}
    </section>
  );
}
