"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { useState, type DragEvent, type FormEvent } from "react";
import type { Habit } from "@htracker/lib/types";

type Props = {
  habits: Habit[];
  busy: boolean;
  onReorder: (orderedIds: string[]) => void;
  onRename: (habitId: string, name: string) => void;
  onDelete: (habitId: string) => void;
};

function move<T>(list: T[], from: number, to: number) {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function QuestManager({
  habits,
  busy,
  onReorder,
  onRename,
  onDelete,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const ids = habits.map((habit) => habit.id);

  function shift(index: number, delta: number) {
    const to = index + delta;
    if (to < 0 || to >= ids.length) return;
    onReorder(move(ids, index, to));
  }

  function startEdit(habit: Habit) {
    setConfirmId(null);
    setEditingId(habit.id);
    setEditName(habit.name);
  }

  function submitEdit(event: FormEvent, habit: Habit) {
    event.preventDefault();
    const name = editName.trim();
    if (name && name !== habit.name) onRename(habit.id, name);
    setEditingId(null);
  }

  function handleDrop(event: DragEvent, targetId: string) {
    event.preventDefault();
    const from = dragId ? ids.indexOf(dragId) : -1;
    const to = ids.indexOf(targetId);
    setDragId(null);
    setOverId(null);
    if (from < 0 || to < 0 || from === to) return;
    onReorder(move(ids, from, to));
  }

  if (habits.length === 0) return null;

  return (
    <ul className="htr-manage">
      {habits.map((habit, index) => {
        const editing = editingId === habit.id;
        const confirming = confirmId === habit.id;

        return (
          <li
            key={habit.id}
            className={`htr-manage-row ${dragId === habit.id ? "is-dragging" : ""} ${overId === habit.id && dragId !== habit.id ? "is-over" : ""}`}
            draggable={!editing && !busy}
            onDragStart={(event) => {
              setDragId(habit.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(event) => {
              if (!dragId) return;
              event.preventDefault();
              setOverId(habit.id);
            }}
            onDragLeave={() =>
              setOverId((cur) => (cur === habit.id ? null : cur))
            }
            onDrop={(event) => handleDrop(event, habit.id)}
            onDragEnd={() => {
              setDragId(null);
              setOverId(null);
            }}
          >
            <GripVertical className="htr-ico htr-grip" aria-hidden="true" />

            {editing ? (
              <form
                className="htr-manage-edit"
                onSubmit={(event) => submitEdit(event, habit)}
              >
                <input
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setEditingId(null);
                  }}
                  maxLength={40}
                  aria-label={`Rename ${habit.name}`}
                  autoFocus
                />
                <button
                  className="htr-icon-btn"
                  type="submit"
                  disabled={busy || !editName.trim()}
                  aria-label="Save name"
                >
                  <Check className="htr-ico" aria-hidden="true" />
                </button>
                <button
                  className="htr-icon-btn"
                  type="button"
                  onClick={() => setEditingId(null)}
                  aria-label="Cancel edit"
                >
                  <X className="htr-ico" aria-hidden="true" />
                </button>
              </form>
            ) : confirming ? (
              <div className="htr-manage-confirm">
                <span>Delete “{habit.name}” and its history?</span>
                <button
                  className="htr-icon-btn is-danger"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setConfirmId(null);
                    onDelete(habit.id);
                  }}
                  aria-label={`Confirm delete ${habit.name}`}
                >
                  <Check className="htr-ico" aria-hidden="true" />
                </button>
                <button
                  className="htr-icon-btn"
                  type="button"
                  onClick={() => setConfirmId(null)}
                  aria-label="Cancel delete"
                >
                  <X className="htr-ico" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <>
                <span className="htr-manage-name">{habit.name}</span>
                <div className="htr-manage-actions">
                  <button
                    className="htr-icon-btn"
                    type="button"
                    disabled={busy || index === 0}
                    onClick={() => shift(index, -1)}
                    aria-label={`Move ${habit.name} up`}
                  >
                    <ArrowUp className="htr-ico" aria-hidden="true" />
                  </button>
                  <button
                    className="htr-icon-btn"
                    type="button"
                    disabled={busy || index === habits.length - 1}
                    onClick={() => shift(index, 1)}
                    aria-label={`Move ${habit.name} down`}
                  >
                    <ArrowDown className="htr-ico" aria-hidden="true" />
                  </button>
                  <button
                    className="htr-icon-btn"
                    type="button"
                    disabled={busy}
                    onClick={() => startEdit(habit)}
                    aria-label={`Edit ${habit.name}`}
                  >
                    <Pencil className="htr-ico" aria-hidden="true" />
                  </button>
                  <button
                    className="htr-icon-btn is-danger"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(null);
                      setConfirmId(habit.id);
                    }}
                    aria-label={`Delete ${habit.name}`}
                  >
                    <Trash2 className="htr-ico" aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
