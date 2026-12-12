"use client";

import { useEffect, useState } from "react";
import { PreviewPanel, TickRow } from "./PreviewPanel";

/** First lift of the program's Upper Body A day: 3 sets of 8-10, 150 s rest. */
const REST_SECONDS = 150;
const SETS = [
  { load: "16 kg × 10" },
  { load: "16 kg × 9" },
  { load: "16 kg × 8" },
];

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Squat in miniature: log a set and the rest timer starts. */
export function SquatPreview() {
  const [logged, setLogged] = useState([true, false, false]);
  /** Counts rests started; null while not resting. A new number restarts the clock. */
  const [rest, setRest] = useState<number | null>(null);
  const [left, setLeft] = useState(REST_SECONDS);
  const done = logged.filter(Boolean).length;

  useEffect(() => {
    if (rest === null) return;
    const ends = Date.now() + REST_SECONDS * 1000;
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((ends - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds === 0) setRest(null);
    }, 250);
    return () => clearInterval(timer);
  }, [rest]);

  function toggle(index: number) {
    const next = logged.map((on, i) => (i === index ? !on : on));
    setLogged(next);
    // Resting only makes sense after logging a set with more to come.
    if (next[index] && next.includes(false)) {
      setLeft(REST_SECONDS);
      setRest((count) => (count ?? 0) + 1);
    } else {
      setRest(null);
    }
  }

  return (
    <PreviewPanel title="Incline dumbbell press" status={`${done} of ${SETS.length} sets`}>
      {SETS.map((set, index) => (
        <TickRow key={set.load} tone="squat" on={logged[index]} onToggle={() => toggle(index)}>
          <span className="min-w-0 flex-1 font-medium">Set {index + 1}</span>
          <span className="flex-none tabular-nums text-muted">{set.load}</span>
        </TickRow>
      ))}
      <div className="flex min-h-[4.5rem] items-center justify-between gap-3 border-t border-line pt-3">
        {rest !== null ? (
          <>
            <span className="text-[0.9375rem] font-medium">Rest</span>
            <span role="timer" className="text-[2.5rem] font-semibold leading-none tracking-[-0.045em] tabular-nums" style={{ color: "var(--squat-strong)" }}>
              {clock(left)}
            </span>
          </>
        ) : (
          <span className="text-[0.9375rem] text-muted">
            {done === SETS.length ? "Lift done. Next up: lat pulldown." : "Log a set to start the rest timer."}
          </span>
        )}
      </div>
    </PreviewPanel>
  );
}
