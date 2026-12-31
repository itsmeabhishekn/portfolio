"use client";

import { X } from "lucide-react";
import { SeasonSelect } from "@watch/components/Editor";
import { addMonths, WHEN_CHOICES } from "@watch/lib/engine";
import type { Entry } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

function savedAs(entry: Entry | undefined): string {
  if (!entry) return "Removed";
  if (entry.picked_at) return "Enjoy. You’ll be asked how it was next time";
  if (entry.state === "want") return "Saved for later";
  if (entry.state === "skip") return "Won’t be suggested";
  if (entry.state === "unseen") return "Marked as not seen";
  return `Seen around ${entry.viewings.at(-1)?.on.slice(0, 4)}`;
}

/** What was just saved, with one-tap corrections. Optional: the next tap moves on. */
export function LastAnswerBar({ log, today }: { log: WatchLog; today: string }) {
  if (!log.last) return null;
  const { key, before } = log.last;
  const entry = log.entries.get(key);
  const name = (entry ?? before)?.meta.title;
  const isNew = entry?.state === "seen" && !entry.picked_at && entry.viewings.length === 1;
  const on = entry?.viewings[0]?.on;
  return (
    <aside key={key} className="wt-last" aria-label="Last answer">
      <p role="status">
        <strong>{name}</strong> {savedAs(entry)}
      </p>
      {isNew ? (
        <div className="wt-chips" role="group" aria-label={`Around when did you see ${name}?`}>
          {WHEN_CHOICES.map(({ label, months }) => {
            const day = addMonths(today, -months);
            return (
              <button
                key={label}
                type="button"
                className="wt-chip"
                aria-pressed={on === day}
                onClick={() => log.change(key, { viewings: [{ on: day, about: true }] })}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}
      {isNew ? <SeasonSelect entry={entry} log={log} /> : null}
      <button type="button" className="wt-link" onClick={log.undo}>
        Undo
      </button>
      <button type="button" className="wt-round is-bare" aria-label="Close" onClick={log.clearLast}>
        <X aria-hidden="true" />
      </button>
    </aside>
  );
}
