"use client";

import { useState, type ReactNode } from "react";
import { Bookmark, Check, Star, X } from "lucide-react";
import { Poster, RATINGS } from "@watch/components/art";
import { titleKey } from "@watch/lib/engine";
import type { Rating, Title } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

/** Fewer votes than this say little about a film. */
const MIN_VOTES = 3;
const votes = new Intl.NumberFormat("en", { notation: "compact" });

export function Score({ title }: { title: Title }) {
  if (title.votes < MIN_VOTES) return <span>Not rated yet</span>;
  return (
    <span className="wt-new-score">
      <Star aria-hidden="true" fill="currentColor" /> {title.score.toFixed(1)}
      <small>{votes.format(title.votes)} votes</small>
    </span>
  );
}

/** How was it? Shown over a poster, because a watched film always has a rating. */
export function Ask({ name, onRate, onCancel }: { name: string; onRate: (rating: Rating) => void; onCancel: () => void }) {
  return (
    <div className="wt-ask" role="group" aria-label={`How was ${name}?`}>
      {RATINGS.map(({ value, label, Icon }) => (
        <button key={value} type="button" className={`is-${value}`} onClick={() => onRate(value)}>
          <Icon aria-hidden="true" />
          {label}
        </button>
      ))}
      <button type="button" onClick={onCancel}>
        <X aria-hidden="true" />
        Cancel
      </button>
    </div>
  );
}

/** One film with its facts, and buttons to save it or mark it as watched. */
export function FilmRow({ title, log, onOpen, children }: { title: Title; log: WatchLog; onOpen: (title: Title) => void; children: ReactNode }) {
  const [asking, setAsking] = useState(false);
  const entry = log.entries.get(titleKey(title));
  const rating = entry?.state === "seen" ? RATINGS.find((r) => r.value === entry.rating) : undefined;
  const saved = entry?.state === "want";
  return (
    <li>
      <button type="button" className="wt-new-open" onClick={() => onOpen(title)}>
        <Poster title={title} />
        <span className="wt-new-text">
          <strong>{title.title}</strong>
          {children}
          {rating ? <span>Watched: {rating.label}</span> : null}
        </span>
      </button>
      {rating ? null : (
        <span className="wt-new-actions">
          <button
            type="button"
            className="wt-round is-bare"
            aria-pressed={saved}
            aria-label={`Save ${title.title} for later`}
            title="Save for later"
            onClick={() => log.answer(title, saved ? "unseen" : "want")}
          >
            <Bookmark aria-hidden="true" fill={saved ? "currentColor" : "none"} />
          </button>
          <button type="button" className="wt-round is-bare" aria-label={`Mark ${title.title} as watched`} title="Watched" onClick={() => setAsking(true)}>
            <Check aria-hidden="true" />
          </button>
        </span>
      )}
      {asking && !rating ? (
        <Ask
          name={title.title}
          onCancel={() => setAsking(false)}
          onRate={(value) => {
            setAsking(false);
            log.answer(title, value);
          }}
        />
      ) : null}
    </li>
  );
}
