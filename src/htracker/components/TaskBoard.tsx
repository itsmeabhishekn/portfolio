"use client";

import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  GripVertical,
  ListPlus,
  Pencil,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useState, useSyncExternalStore, type DragEvent, type FormEvent } from "react";
import {
  completedTasks,
  dueLabel,
  LIST_NAME_MAX,
  openSubtasks,
  openTasks,
  smartGroups,
  STARRED_VIEW,
  starredTasks,
  TASK_TITLE_MAX,
} from "@htracker/lib/tasks";
import type { TaskActions } from "@htracker/lib/useTasks";
import type { Task, TaskList } from "@htracker/lib/types";
import { readTaskSort, saveTaskSort, subscribeTaskSort, type TaskSort } from "@htracker/lib/view-pref";

const SORTS: Array<[TaskSort, string]> = [
  ["manual", "My order"],
  ["smart", "Smart"],
];

type Props = {
  today: string;
  lists: TaskList[];
  tasks: Task[];
  actions: TaskActions;
};

function move<T>(list: T[], from: number, to: number) {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function DueChip({ due, today }: { due: string; today: string }) {
  const { text, tone } = dueLabel(due, today);
  return (
    <span className={`htr-due is-${tone}`}>
      <Calendar className="htr-ico" aria-hidden="true" />
      {text}
    </span>
  );
}

export function TaskBoard({ today, lists, tasks, actions }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  // The open task as it was when opened; Smart order keeps it in place by this.
  const [held, setHeld] = useState<Task | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [newList, setNewList] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"list" | "clear" | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  // Fall back to the first list when the picked one is gone (deleted, or none yet).
  const active =
    picked === STARRED_VIEW || lists.some((l) => l.id === picked) ? picked! : (lists[0]?.id ?? "");
  const starredView = active === STARRED_VIEW;
  const list = lists.find((l) => l.id === active) ?? null;
  const listName = new Map(lists.map((l) => [l.id, l.name]));

  const sort = useSyncExternalStore(subscribeTaskSort, readTaskSort, () => "manual" as const);
  const smart = !starredView && sort === "smart";
  const groups = smart ? smartGroups(tasks, active, today, held?.id === openId ? held : null) : [];
  // First task of each Smart group, which gets the group's heading above it.
  const headings = new Map(groups.map((g) => [g.tasks[0].id, g.name]));
  const shown = starredView
    ? starredTasks(tasks)
    : smart
      ? groups.flatMap((g) => g.tasks)
      : openTasks(tasks, active);
  const manual = !starredView && !smart;
  const done = starredView ? [] : completedTasks(tasks, active);
  const shownIds = shown.map((t) => t.id);

  function pick(id: string) {
    setPicked(id);
    setOpenId(null);
    setConfirm(null);
    setRenaming(null);
  }

  function add(event: FormEvent) {
    event.preventDefault();
    const title = draft.trim();
    if (!title || !active) return;
    if (starredView) {
      // Like Google Tasks: a task added under Starred goes to the first list, starred.
      if (lists[0]) actions.addTask(lists[0].id, title, { starred: true });
    } else {
      actions.addTask(active, title);
    }
    setDraft("");
  }

  function submitNewList(event: FormEvent) {
    event.preventDefault();
    const id = actions.addList(newList ?? "");
    setNewList(null);
    if (id) pick(id);
  }

  function submitRename(event: FormEvent) {
    event.preventDefault();
    if (list && renaming?.trim()) actions.renameList(list.id, renaming);
    setRenaming(null);
  }

  function handleDrop(event: DragEvent, targetId: string) {
    event.preventDefault();
    const from = dragId ? shownIds.indexOf(dragId) : -1;
    const to = shownIds.indexOf(targetId);
    setDragId(null);
    setOverId(null);
    if (from < 0 || to < 0 || from === to) return;
    actions.reorder(active, move(shownIds, from, to));
  }

  const openCount = (listId: string) => openTasks(tasks, listId).length;

  return (
    <div className="htr-tasks">
      <nav className="htr-panel htr-tlists" aria-label="Task lists">
        <p className="htr-kicker htr-tlists-head">Lists</p>
        <ul>
          <li>
            <button
              type="button"
              className={`htr-tlist ${starredView ? "is-on" : ""}`}
              aria-current={starredView ? "page" : undefined}
              onClick={() => pick(STARRED_VIEW)}
            >
              <Star className="htr-ico" aria-hidden="true" />
              <span>Starred</span>
              <em>{starredTasks(tasks).length || ""}</em>
            </button>
          </li>
          {lists.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                className={`htr-tlist ${l.id === active ? "is-on" : ""}`}
                aria-current={l.id === active ? "page" : undefined}
                onClick={() => pick(l.id)}
              >
                <span>{l.name}</span>
                <em>{openCount(l.id) || ""}</em>
              </button>
            </li>
          ))}
          <li>
            {newList === null ? (
              <button type="button" className="htr-tlist htr-tlist-new" onClick={() => setNewList("")}>
                <ListPlus className="htr-ico" aria-hidden="true" />
                <span>New list</span>
              </button>
            ) : (
              <form className="htr-manage-edit htr-tlist-form" onSubmit={submitNewList}>
                <input
                  value={newList}
                  onChange={(e) => setNewList(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setNewList(null);
                  }}
                  placeholder="List name"
                  maxLength={LIST_NAME_MAX}
                  aria-label="New list name"
                  autoFocus
                />
                <button className="htr-icon-btn" type="submit" disabled={!newList.trim()} aria-label="Create list">
                  <Check className="htr-ico" aria-hidden="true" />
                </button>
                <button className="htr-icon-btn" type="button" onClick={() => setNewList(null)} aria-label="Cancel">
                  <X className="htr-ico" aria-hidden="true" />
                </button>
              </form>
            )}
          </li>
        </ul>
      </nav>

      <section className="htr-panel htr-tmain" aria-label={starredView ? "Starred tasks" : list?.name}>
        <div className="htr-panel-head">
          {renaming !== null && list ? (
            <form className="htr-manage-edit" onSubmit={submitRename}>
              <input
                value={renaming}
                onChange={(e) => setRenaming(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setRenaming(null);
                }}
                maxLength={LIST_NAME_MAX}
                aria-label={`Rename ${list.name}`}
                autoFocus
              />
              <button className="htr-icon-btn" type="submit" disabled={!renaming.trim()} aria-label="Save name">
                <Check className="htr-ico" aria-hidden="true" />
              </button>
              <button className="htr-icon-btn" type="button" onClick={() => setRenaming(null)} aria-label="Cancel">
                <X className="htr-ico" aria-hidden="true" />
              </button>
            </form>
          ) : confirm === "list" && list ? (
            <div className="htr-manage-confirm">
              <span>Delete “{list.name}” and all its tasks?</span>
              <button
                className="htr-icon-btn is-danger"
                type="button"
                onClick={() => {
                  setConfirm(null);
                  actions.deleteList(list.id);
                }}
                aria-label={`Confirm delete ${list.name}`}
              >
                <Check className="htr-ico" aria-hidden="true" />
              </button>
              <button className="htr-icon-btn" type="button" onClick={() => setConfirm(null)} aria-label="Cancel">
                <X className="htr-ico" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <h2>{starredView ? "Starred" : list?.name}</h2>
              {list ? (
                <div className="htr-panel-tools">
                  <button
                    className="htr-icon-btn"
                    type="button"
                    onClick={() => {
                      setConfirm(null);
                      setRenaming(list.name);
                    }}
                    aria-label={`Rename ${list.name}`}
                  >
                    <Pencil className="htr-ico" aria-hidden="true" />
                  </button>
                  <button
                    className="htr-icon-btn is-danger"
                    type="button"
                    disabled={lists.length <= 1}
                    title={lists.length <= 1 ? "Your only list can't be deleted" : undefined}
                    onClick={() => setConfirm("list")}
                    aria-label={`Delete ${list.name}`}
                  >
                    <Trash2 className="htr-ico" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>

        <form className="htr-add" onSubmit={add}>
          <Plus className="htr-ico" aria-hidden="true" />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={starredView ? "Add a starred task" : "Add a task"}
            maxLength={TASK_TITLE_MAX}
            aria-label="New task"
          />
          <button className="htr-btn" type="submit" disabled={!draft.trim()}>
            Add
          </button>
        </form>

        {list && shown.length > 0 ? (
          <div className="htr-tsortbar">
            <p>{smart ? "Sorted by due date and star" : "In the order you set"}</p>
            <div className="htr-tsort" role="group" aria-label="Sort tasks">
              {SORTS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={sort === value}
                  onClick={() => saveTaskSort(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {shown.length === 0 ? (
          <p className="htr-empty">
            {starredView
              ? "Star a task to see it here."
              : done.length > 0
                ? "All done. Nice."
                : "No tasks yet."}
          </p>
        ) : (
          <ul className="htr-tlist-items">
            {shown.flatMap((task, index) => {
              const heading = headings.get(task.id);
              const item = (
                <li
                  key={task.id}
                  className={`htr-titem ${dragId === task.id ? "is-dragging" : ""} ${overId === task.id && dragId !== task.id ? "is-over" : ""}`}
                  onDragOver={(e) => {
                    if (!dragId) return;
                    e.preventDefault();
                    setOverId(task.id);
                  }}
                  onDragLeave={() => setOverId((cur) => (cur === task.id ? null : cur))}
                  onDrop={(e) => handleDrop(e, task.id)}
                >
                  <TaskRow
                    task={task}
                    today={today}
                    listLabel={starredView ? listName.get(task.list_id) : undefined}
                    subtaskCount={openSubtasks(tasks, task.id).length}
                    open={openId === task.id}
                    onOpen={() => {
                      setHeld(task);
                      setOpenId((cur) => (cur === task.id ? null : task.id));
                    }}
                    actions={actions}
                    draggable={manual && openId !== task.id}
                    onDragStart={(e) => {
                      setDragId(task.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverId(null);
                    }}
                  />
                  {openId === task.id ? (
                    <TaskEditor
                      key={task.id}
                      task={task}
                      lists={lists}
                      actions={actions}
                      canUp={manual && index > 0}
                      canDown={manual && index < shown.length - 1}
                      onShift={
                        smart
                          ? undefined
                          : (delta) => actions.reorder(active, move(shownIds, index, index + delta))
                      }
                      onClose={() => setOpenId(null)}
                    />
                  ) : null}
                  <Subtasks
                    parent={task}
                    tasks={tasks}
                    today={today}
                    openId={openId}
                    setOpenId={setOpenId}
                    lists={lists}
                    actions={actions}
                    adding={openId === task.id}
                  />
                </li>
              );
              if (!heading) return [item];
              // One flat list, so a task that changes group moves instead of remounting.
              return [
                <li key={heading} className="htr-tgroup">
                  <h3>{heading}</h3>
                </li>,
                item,
              ];
            })}
          </ul>
        )}

        {done.length > 0 ? (
          <div className="htr-tdone">
            <div className="htr-tdone-head">
              <button
                type="button"
                className="htr-tdone-toggle"
                aria-expanded={showDone}
                onClick={() => setShowDone((on) => !on)}
              >
                {showDone ? (
                  <ChevronDown className="htr-ico" aria-hidden="true" />
                ) : (
                  <ChevronRight className="htr-ico" aria-hidden="true" />
                )}
                Completed ({done.length})
              </button>
              {confirm === "clear" ? (
                <span className="htr-manage-confirm htr-tdone-confirm">
                  <span>Delete all completed?</span>
                  <button
                    className="htr-icon-btn is-danger"
                    type="button"
                    onClick={() => {
                      setConfirm(null);
                      actions.clearCompleted(active);
                    }}
                    aria-label="Confirm delete completed tasks"
                  >
                    <Check className="htr-ico" aria-hidden="true" />
                  </button>
                  <button className="htr-icon-btn" type="button" onClick={() => setConfirm(null)} aria-label="Cancel">
                    <X className="htr-ico" aria-hidden="true" />
                  </button>
                </span>
              ) : showDone ? (
                <button type="button" className="htr-edit-toggle" onClick={() => setConfirm("clear")}>
                  Clear all
                </button>
              ) : null}
            </div>
            {showDone ? (
              <ul className="htr-tlist-items">
                {done.map((task) => (
                  <li key={task.id} className="htr-titem is-done">
                    <div className="htr-trow">
                      <button
                        type="button"
                        className="htr-tcheck is-on"
                        aria-label={`Mark “${task.title}” not done`}
                        onClick={() => actions.setCompleted(task.id, false)}
                      >
                        <Check className="htr-ico" aria-hidden="true" />
                      </button>
                      <span className="htr-tbody">
                        <span className="htr-ttitle">{task.title}</span>
                        {task.completed_at ? (
                          <span className="htr-tmeta">
                            {task.parent_id ? "Subtask · " : ""}
                            Done{" "}
                            {new Date(task.completed_at).toLocaleDateString("en-IN", {
                              weekday: "short",
                              day: "numeric",
                              month: "short",
                            })}
                          </span>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        className="htr-icon-btn is-danger"
                        aria-label={`Delete “${task.title}”`}
                        onClick={() => actions.deleteTask(task.id)}
                      >
                        <Trash2 className="htr-ico" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}

function TaskRow({
  task,
  today,
  listLabel,
  subtaskCount,
  open,
  onOpen,
  actions,
  draggable,
  onDragStart,
  onDragEnd,
  sub = false,
}: {
  task: Task;
  today: string;
  listLabel?: string;
  subtaskCount?: number;
  open: boolean;
  onOpen: () => void;
  actions: TaskActions;
  draggable?: boolean;
  onDragStart?: (event: DragEvent) => void;
  onDragEnd?: () => void;
  sub?: boolean;
}) {
  return (
    <div
      className={`htr-trow ${open ? "is-open" : ""} ${sub ? "is-sub" : ""}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      {draggable ? <GripVertical className="htr-ico htr-grip htr-tgrip" aria-hidden="true" /> : null}
      <button
        type="button"
        className="htr-tcheck"
        aria-label={`Mark “${task.title}” done`}
        onClick={() => actions.setCompleted(task.id, true)}
      >
        <Check className="htr-ico" aria-hidden="true" />
      </button>
      <button type="button" className="htr-tbody" aria-expanded={open} onClick={onOpen}>
        <span className="htr-ttitle">{task.title}</span>
        {task.notes ? <span className="htr-tnotes">{task.notes}</span> : null}
        {task.due || listLabel || subtaskCount ? (
          <span className="htr-tmeta">
            {task.due ? <DueChip due={task.due} today={today} /> : null}
            {listLabel ? <span>{listLabel}</span> : null}
            {subtaskCount ? <span>{subtaskCount} subtask{subtaskCount === 1 ? "" : "s"}</span> : null}
          </span>
        ) : null}
      </button>
      {sub ? null : (
        <button
          type="button"
          className={`htr-icon-btn htr-star ${task.starred ? "is-on" : ""}`}
          aria-pressed={task.starred}
          aria-label={task.starred ? `Unstar “${task.title}”` : `Star “${task.title}”`}
          onClick={() => actions.updateTask(task.id, { starred: !task.starred })}
        >
          <Star className="htr-ico" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function Subtasks({
  parent,
  tasks,
  today,
  openId,
  setOpenId,
  lists,
  actions,
  adding,
}: {
  parent: Task;
  tasks: Task[];
  today: string;
  openId: string | null;
  setOpenId: (update: (cur: string | null) => string | null) => void;
  lists: TaskList[];
  actions: TaskActions;
  adding: boolean;
}) {
  const [draft, setDraft] = useState("");
  const subs = openSubtasks(tasks, parent.id);
  if (subs.length === 0 && !adding) return null;

  function add(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    actions.addTask(parent.list_id, draft, { parentId: parent.id });
    setDraft("");
  }

  return (
    <ul className="htr-tsubs">
      {subs.map((sub) => (
        <li key={sub.id}>
          <TaskRow
            task={sub}
            today={today}
            open={openId === sub.id}
            onOpen={() => setOpenId((cur) => (cur === sub.id ? null : sub.id))}
            actions={actions}
            sub
          />
          {openId === sub.id ? (
            <TaskEditor key={sub.id} task={sub} lists={lists} actions={actions} onClose={() => setOpenId(() => null)} />
          ) : null}
        </li>
      ))}
      {adding ? (
        <li>
          <form className="htr-tsub-add" onSubmit={add}>
            <Plus className="htr-ico" aria-hidden="true" />
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Add a subtask"
              maxLength={TASK_TITLE_MAX}
              aria-label={`New subtask of ${parent.title}`}
            />
          </form>
        </li>
      ) : null}
    </ul>
  );
}

function TaskEditor({
  task,
  lists,
  actions,
  canUp = false,
  canDown = false,
  onShift,
  onClose,
}: {
  task: Task;
  lists: TaskList[];
  actions: TaskActions;
  canUp?: boolean;
  canDown?: boolean;
  onShift?: (delta: number) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const sub = Boolean(task.parent_id);

  function saveTitle() {
    const next = title.trim();
    if (!next) setTitle(task.title);
    else if (next !== task.title) actions.updateTask(task.id, { title: next });
  }

  function saveNotes() {
    if (notes !== task.notes) actions.updateTask(task.id, { notes });
  }

  return (
    <div className="htr-teditor">
      <input
        className="htr-tfield htr-tfield-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={saveTitle}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") onClose();
        }}
        maxLength={TASK_TITLE_MAX}
        aria-label="Title"
      />
      <textarea
        className="htr-tfield"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={saveNotes}
        placeholder="Details"
        rows={2}
        aria-label="Details"
      />
      <div className="htr-teditor-row">
        <label className="htr-tdate">
          <Calendar className="htr-ico" aria-hidden="true" />
          <input
            type="date"
            value={task.due ?? ""}
            onChange={(e) => actions.updateTask(task.id, { due: e.target.value || null })}
            aria-label="Due date"
          />
        </label>
        {task.due ? (
          <button
            type="button"
            className="htr-icon-btn"
            aria-label="Clear due date"
            onClick={() => actions.updateTask(task.id, { due: null })}
          >
            <X className="htr-ico" aria-hidden="true" />
          </button>
        ) : null}
        {!sub && lists.length > 1 ? (
          <select
            className="htr-tselect"
            value={task.list_id}
            onChange={(e) => actions.moveToList(task.id, e.target.value)}
            aria-label="Move to list"
          >
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        ) : null}
        <span className="htr-teditor-spacer" />
        {onShift ? (
          <>
            <button
              type="button"
              className="htr-icon-btn"
              disabled={!canUp}
              onClick={() => onShift(-1)}
              aria-label="Move up"
            >
              <ArrowUp className="htr-ico" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="htr-icon-btn"
              disabled={!canDown}
              onClick={() => onShift(1)}
              aria-label="Move down"
            >
              <ArrowDown className="htr-ico" aria-hidden="true" />
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="htr-icon-btn is-danger"
          onClick={() => actions.deleteTask(task.id)}
          aria-label={sub ? "Delete subtask" : "Delete task and its subtasks"}
        >
          <Trash2 className="htr-ico" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
