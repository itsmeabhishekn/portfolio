"use client";

import { X } from "lucide-react";
import { SeasonSelect } from "@watch/components/Editor";
import { WatchSliders } from "@watch/components/Sliders";
import type { Entry } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

function savedAs(entry: Entry | undefined): string {
  if (!entry) return "Removed";
  if (entry.picked_at) return "On your list. You’ll be asked how it was";
  if (entry.state === "want") return "Saved for later";
  if (entry.state === "skip") return "Won’t be suggested";
  if (entry.state === "unseen") return "Marked as not seen";
  return { loved: "Loved it", liked: "Liked it", disliked: "Didn’t like it" }[entry.rating ?? "liked"];
}

/** What was just saved, with one-tap corrections. Optional: the next tap moves on. */
export function LastAnswerBar({ log, today }: { log: WatchLog; today: string }) {
  if (!log.last) return null;
  const { key, before } = log.last;
  const entry = log.entries.get(key);
  const name = (entry ?? before)?.meta.title;
  const isNew = entry?.state === "seen" && !entry.picked_at && entry.viewings.length === 1;
  return (
    <aside key={key} className="wt-last" aria-label="Last answer">
      <p role="status">
        <strong>{name}</strong> {savedAs(entry)}
      </p>
      {isNew ? <WatchSliders entry={entry} log={log} today={today} /> : null}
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
