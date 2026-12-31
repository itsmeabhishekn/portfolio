"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { addMonths, entryKey, MEMORY_STEPS, whenSteps, whenStepOf } from "@watch/lib/engine";
import type { Entry, Viewing } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

/** A labelled slider over named steps. It saves once, when it is let go, not on every step it passes. */
function StepSlider({ label, steps, value, onCommit }: { label: string; steps: readonly string[]; value: number; onCommit: (step: number) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const step = Math.min(draft ?? value, steps.length - 1);

  // React's onChange follows every move; the browser's own change event comes at the end.
  const commit = useEffectEvent((next: number) => {
    setDraft(null);
    if (next !== value) onCommit(next);
  });
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const done = () => commit(Number(el.value));
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  }, []);

  return (
    <div className="wt-slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{steps[step]}</output>
      <input
        ref={input}
        id={id}
        type="range"
        min={0}
        max={steps.length - 1}
        step={1}
        value={step}
        aria-valuetext={steps[step]}
        onChange={(e) => setDraft(Number(e.target.value))}
      />
    </div>
  );
}

/** How long ago a title was seen, and how well it is remembered. Both belong to its latest viewing. */
export function WatchSliders({ entry, log, today }: { entry: Entry; log: WatchLog; today: string }) {
  const last = entry.viewings.at(-1);
  if (!last) return null;
  const when = whenSteps(entry.meta, today);
  const save = (patch: Partial<Viewing>) => log.change(entryKey(entry), { viewings: [...entry.viewings.slice(0, -1), { ...last, ...patch }] });
  return (
    <div className="wt-sliders">
      {/* With several viewings, moving the last one could put them out of order. */}
      {entry.viewings.length === 1 && when.length > 1 ? (
        <StepSlider
          label="When did you see it?"
          steps={when.map((s) => s.label)}
          value={whenStepOf(when, last.on, today)}
          onCommit={(step) => save({ on: addMonths(today, -when[step].months), about: true })}
        />
      ) : null}
      <StepSlider
        label="How well do you remember it?"
        steps={MEMORY_STEPS}
        value={last.memory ?? 0}
        onCommit={(step) => save({ memory: step || undefined })}
      />
    </div>
  );
}
