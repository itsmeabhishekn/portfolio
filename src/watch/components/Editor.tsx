"use client";

import { useState } from "react";
import { WatchSliders } from "@watch/components/Sliders";
import { enjoyed, entryKey } from "@watch/lib/engine";
import type { Entry, Viewing } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

/** "Watched around 2019", "Watched 3 May 2024", or "No date". */
export const watchedText = (v: Viewing | null) =>
  !v?.on
    ? "No date"
    : `Watched ${dateText(v)}`;

const dateText = (v: Viewing) =>
  v.about
    ? `around ${v.on.slice(0, 4)}`
    : new Date(`${v.on}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** When it was watched, how far, and whether it may come back. For a title already in the history. */
export function EntryEditor({ entry, log, today, onRemoved }: { entry: Entry; log: WatchLog; today: string; onRemoved: () => void }) {
  const key = entryKey(entry);
  const [day, setDay] = useState(today);
  const badDay = !day || day > today;
  return (
    <div className="wt-editor">
      <h3>Your history</h3>
      <ul className="wt-viewings">
        {entry.viewings.map((v, i) => (
          <li key={`${v.on}-${i}`}>
            {watchedText(v)}
            {entry.viewings.length > 1 ? (
              <button
                type="button"
                className="wt-link"
                aria-label={`Remove: ${watchedText(v)}`}
                onClick={() => log.change(key, { viewings: entry.viewings.filter((_, at) => at !== i) })}
              >
                Remove
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <WatchSliders entry={entry} log={log} today={today} />
      <p className="wt-facts">{enjoyed(entry) ? "Set both to have it suggested for a rewatch." : "Only titles you loved or liked are suggested for a rewatch."}</p>
      <div className="wt-actions">
        <label>
          Date <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} />
        </label>
        <button
          type="button"
          className="wt-btn is-glass"
          disabled={badDay}
          onClick={() => log.change(key, { viewings: [...entry.viewings, { on: day, about: false }].sort((a, b) => a.on.localeCompare(b.on)) })}
        >
          Watched it again
        </button>
        {entry.viewings.length <= 1 ? (
          <button type="button" className="wt-btn is-glass" disabled={badDay} onClick={() => log.change(key, { viewings: [{ ...entry.viewings[0], on: day, about: false }] })}>
            {entry.viewings[0]?.on ? "Correct the date" : "Set the date"}
          </button>
        ) : null}
        <SeasonSelect entry={entry} log={log} />
      </div>
      <div className="wt-actions">
        <label className="wt-check">
          <input type="checkbox" checked={!entry.muted} onChange={(e) => log.change(key, { muted: !e.target.checked })} />
          {entry.media === "tv" ? "Suggest rewatches and new seasons" : "Suggest a rewatch after some years"}
        </label>
        <button
          type="button"
          className="wt-link"
          onClick={() => {
            log.remove(key);
            onRemoved();
          }}
        >
          Remove from history
        </button>
      </div>
    </div>
  );
}

export function SeasonSelect({ entry, log }: { entry: Entry; log: WatchLog }) {
  const total = entry.meta.seasons ?? 0;
  if (entry.media !== "tv" || total < 2) return null;
  return (
    <label>
      Seen up to{" "}
      <select value={entry.seasons_seen ?? total} onChange={(e) => log.change(entryKey(entry), { seasons_seen: Number(e.target.value) })}>
        {Array.from({ length: total }, (_, i) => (
          <option key={i} value={i + 1}>
            {i + 1 === total ? `season ${total} (all)` : `season ${i + 1}`}
          </option>
        ))}
      </select>
    </label>
  );
}
