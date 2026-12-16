"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { SLOTS, WEEKDAYS } from "@htracker/lib/schedule";
import type { Habit, HabitSettings } from "@htracker/lib/types";

type Often = "daily" | "days" | "weekly";

const OFTEN: Array<{ value: Often; label: string }> = [
  { value: "daily", label: "Every day" },
  { value: "days", label: "Set days" },
  { value: "weekly", label: "Times a week" },
];

/** One habit's settings. Mount it to open it. */
export function HabitSettingsDialog({
  habit,
  busy,
  onSave,
  onPause,
  onDelete,
  onClose,
}: {
  habit: Habit;
  busy: boolean;
  /** Resolves to what went wrong, or null once saved. */
  onSave: (settings: HabitSettings) => Promise<string | null>;
  onPause: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [name, setName] = useState(habit.name);
  const [often, setOften] = useState<Often>(
    habit.days ? "days" : habit.per_week ? "weekly" : "daily",
  );
  const [days, setDays] = useState<number[]>(habit.days ?? []);
  const [perWeek, setPerWeek] = useState(habit.per_week ?? 3);
  const [slot, setSlot] = useState(habit.slot);
  const [smallest, setSmallest] = useState(habit.smallest);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const needsDay = often === "days" && days.length === 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || needsDay) return;
    setProblem("");
    const error = await onSave({
      name: name.trim(),
      // All seven days is simply every day.
      days: often === "days" && days.length < 7 ? [...days].sort((a, b) => a - b) : null,
      per_week: often === "weekly" ? perWeek : null,
      slot,
      smallest: smallest.trim(),
    });
    if (error) setProblem(error);
    else onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="htr-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form onSubmit={(event) => void submit(event)}>
        <header>
          <h2 id={titleId}>Habit settings</h2>
          <button className="htr-icon-btn" type="button" aria-label="Close" onClick={onClose}>
            <X className="htr-ico" aria-hidden="true" />
          </button>
        </header>

        <label className="htr-field">
          <span>Name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            required
          />
        </label>

        <fieldset className="htr-field">
          <legend>How often</legend>
          <div className="htr-pills">
            {OFTEN.map(({ value, label }) => (
              <label key={value} className="htr-pill">
                <input
                  type="radio"
                  name="often"
                  checked={often === value}
                  onChange={() => setOften(value)}
                />
                {label}
              </label>
            ))}
          </div>
          {often === "days" ? (
            <>
              <div className="htr-pills htr-days" role="group" aria-label="Days">
                {WEEKDAYS.map((label, index) => {
                  const day = index + 1;
                  return (
                    <label key={label} className="htr-pill">
                      <input
                        type="checkbox"
                        checked={days.includes(day)}
                        onChange={() =>
                          setDays((cur) =>
                            cur.includes(day) ? cur.filter((other) => other !== day) : [...cur, day],
                          )
                        }
                      />
                      {label}
                    </label>
                  );
                })}
              </div>
              {needsDay ? <p>Pick at least one day.</p> : null}
            </>
          ) : null}
          {often === "weekly" ? (
            <>
              <div className="htr-pills" role="group" aria-label="Times a week">
                {[1, 2, 3, 4, 5, 6].map((count) => (
                  <label key={count} className="htr-pill">
                    <input
                      type="radio"
                      name="per-week"
                      checked={perWeek === count}
                      onChange={() => setPerWeek(count)}
                    />
                    {count}x
                  </label>
                ))}
              </div>
              <p>Any days, Monday to Sunday. The streak counts weeks.</p>
            </>
          ) : null}
        </fieldset>

        <fieldset className="htr-field">
          <legend>When</legend>
          <div className="htr-pills">
            {SLOTS.map((option) => (
              <label key={option.slot} className="htr-pill">
                <input
                  type="radio"
                  name="slot"
                  checked={slot === option.slot}
                  onChange={() => setSlot(option.slot)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="htr-field">
          <span>Smallest version (optional)</span>
          <input
            value={smallest}
            onChange={(event) => setSmallest(event.target.value)}
            maxLength={60}
            placeholder="What still counts on a bad day"
          />
        </label>

        {problem ? (
          <p className="htr-problem" role="alert">
            {problem}
          </p>
        ) : null}

        {confirming ? (
          <footer>
            <p>Delete “{habit.name}” and its history?</p>
            <button className="htr-act is-danger" type="button" disabled={busy} onClick={onDelete}>
              Delete
            </button>
            <button className="htr-act" type="button" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </footer>
        ) : (
          <footer>
            <button className="htr-btn" type="submit" disabled={busy || !name.trim() || needsDay}>
              Save
            </button>
            <span />
            <button className="htr-act" type="button" disabled={busy} onClick={onPause}>
              Pause
            </button>
            <button
              className="htr-act is-danger"
              type="button"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              Delete
            </button>
          </footer>
        )}
      </form>
    </dialog>
  );
}
