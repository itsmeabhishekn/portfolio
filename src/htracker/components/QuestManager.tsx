"use client";

import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useState, type DragEvent } from "react";
import { scheduleLabel, SLOTS } from "@htracker/lib/schedule";
import type { Habit } from "@htracker/lib/types";

type Props = {
  habits: Habit[];
  paused: Habit[];
  busy: boolean;
  onReorder: (orderedIds: string[]) => void;
  onOpen: (habitId: string) => void;
  onPause: (habitId: string, archived: boolean) => void;
};

function move<T>(list: T[], from: number, to: number) {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function QuestManager({
  habits,
  paused,
  busy,
  onReorder,
  onOpen,
  onPause,
}: Props) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const ids = habits.map((habit) => habit.id);

  function shift(index: number, delta: number) {
    const to = index + delta;
    if (to < 0 || to >= ids.length) return;
    onReorder(move(ids, index, to));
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

  return (
    <>
    <ul className="htr-manage">
      {habits.map((habit, index) => {
        return (
          <li
            key={habit.id}
            className={`htr-manage-row ${dragId === habit.id ? "is-dragging" : ""} ${overId === habit.id && dragId !== habit.id ? "is-over" : ""}`}
            draggable={!busy}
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

            <button
              className="htr-manage-open"
              type="button"
              onClick={() => onOpen(habit.id)}
              aria-label={`Settings for ${habit.name}`}
            >
              <span className="htr-manage-name">{habit.name}</span>
              <span className="htr-sched">
                {scheduleLabel(habit)}
                {habit.slot === "any"
                  ? ""
                  : `, ${SLOTS.find((row) => row.slot === habit.slot)?.label.toLowerCase()}`}
              </span>
            </button>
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
            </div>
          </li>
        );
      })}
    </ul>
    {paused.length > 0 ? (
      <section className="htr-paused">
        <h3>Paused</h3>
        <ul className="htr-manage">
          {paused.map((habit) => (
            <li key={habit.id} className="htr-manage-row">
              <span className="htr-manage-name">{habit.name}</span>
              <button
                className="htr-act"
                type="button"
                disabled={busy}
                onClick={() => onPause(habit.id, false)}
                aria-label={`Resume ${habit.name}`}
              >
                Resume
              </button>
            </li>
          ))}
        </ul>
      </section>
    ) : null}
    </>
  );
}
