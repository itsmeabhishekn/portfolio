"use client";

import { Award, ThumbsDown, ThumbsUp } from "lucide-react";
import { reasonsFor } from "@watch/lib/engine";
import { GENRE_NAMES } from "@watch/lib/genres";
import { honours } from "@watch/lib/lists";
import type { Title } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

/** Is it worth a watch? Awards first, then what your own ratings say for and against it. */
export function Reasons({ title, log }: { title: Title; log: WatchLog }) {
  const awards = honours(title);
  const own = reasonsFor(title, [...log.entries.values()], GENRE_NAMES);
  if (awards.length + own.length === 0) return null;
  return (
    <ul className="wt-reasons" aria-label="Is it worth a watch?">
      {awards.map((text) => (
        <li key={text} className="is-award">
          <Award aria-hidden="true" />
          <span>{text}</span>
        </li>
      ))}
      {own.map(({ text, good }) => (
        <li key={text} className={good ? "is-good" : "is-bad"}>
          {good ? <ThumbsUp aria-hidden="true" /> : <ThumbsDown aria-hidden="true" />}
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}
