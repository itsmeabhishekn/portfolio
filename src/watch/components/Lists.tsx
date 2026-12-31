"use client";

import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { Poster, RATINGS } from "@watch/components/art";
import { titleKey } from "@watch/lib/engine";
import { bareTitle, LISTS } from "@watch/lib/lists";
import type { Entry, Title } from "@watch/lib/types";
import type { Catalog } from "@watch/lib/useCatalog";
import type { WatchLog } from "@watch/lib/useWatchLog";

type Item = { title: Title; label: string };

/** Critics' picks, award winners and favourites, to work through and tick off. */
export function Lists({ log, catalog, onOpen }: { log: WatchLog; catalog: Catalog; onOpen: (title: Title, note?: string) => void }) {
  const { titles, best, errors, loadList } = catalog;
  const [id, setId] = useState(LISTS[0].id);
  const [hideSeen, setHideSeen] = useState(false);
  const list = LISTS.find((l) => l.id === id)!;
  useEffect(() => void loadList(list), [list, loadList]);

  const items: Item[] =
    "rows" in list
      ? list.rows.map((row) => ({ title: titles.get(row[0]) ?? bareTitle(row), label: String(row[3] ?? row[2]) }))
      : (best[id] ?? []).map((title, i) => ({ title, label: String(i + 1) }));
  const entryOf = (title: Title) => log.entries.get(titleKey(title));
  const seen = items.filter(({ title }) => entryOf(title)?.state === "seen").length;
  const shown = hideSeen ? items.filter(({ title }) => entryOf(title)?.state !== "seen") : items;
  const error = errors[id];

  return (
    <section className="wt-page">
      <h1>{list.heading}</h1>
      <p className="wt-lead">
        {list.about}
        {list.source ? (
          <>
            {" "}
            Source: <a href={list.source.url}>{list.source.name}</a>.
          </>
        ) : null}
      </p>
      <div className="wt-chips is-scroll" role="group" aria-label="List">
        {LISTS.map((l) => (
          <button key={l.id} type="button" className="wt-chip" aria-pressed={l.id === id} onClick={() => setId(l.id)}>
            {l.label}
          </button>
        ))}
      </div>

      {items.length ? (
        <div className="wt-progress">
          <span>
            {seen} of {items.length} watched
          </span>
          <label>
            <input type="checkbox" checked={hideSeen} onChange={(e) => setHideSeen(e.target.checked)} />
            Hide watched
          </label>
          <div role="progressbar" aria-label="Watched" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={seen}>
            <span style={{ transform: `scaleX(${seen / items.length})` }} />
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="wt-alert">
          {error}{" "}
          <button type="button" className="wt-link" onClick={() => void loadList(list)}>
            Try again
          </button>
        </p>
      ) : items.length === 0 ? (
        <p className="wt-facts" role="status">
          Loading the list…
        </p>
      ) : null}

      <ul key={id} className="wt-posters">
        {shown.map(({ title, label }) => (
          <ListTile key={titleKey(title)} title={title} label={label} entry={entryOf(title)} log={log} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  );
}

/** A poster with a tick. The tick asks how it was, because a watched film always has a rating. */
function ListTile({ title, label, entry, log, onOpen }: Item & { entry: Entry | undefined; log: WatchLog; onOpen: (title: Title) => void }) {
  const [asking, setAsking] = useState(false);
  const rating = entry?.state === "seen" ? RATINGS.find((r) => r.value === entry.rating) : undefined;
  return (
    <li className={`wt-tile is-listed ${rating ? "is-seen" : ""}`}>
      <div className="wt-tile-lift">
        <button type="button" className="wt-tile-open" aria-label={`${title.title}. ${rating ? `Watched: ${rating.label}` : "Not watched"}`} onClick={() => onOpen(title)}>
          <Poster key={title.poster} title={title} />
        </button>
        {asking && !rating ? (
          <div className="wt-ask" role="group" aria-label={`How was ${title.title}?`}>
            {RATINGS.map(({ value, label: name, Icon }) => (
              <button
                key={value}
                type="button"
                className={`is-${value}`}
                onClick={() => {
                  setAsking(false);
                  log.answer(title, value);
                }}
              >
                <Icon aria-hidden="true" />
                {name}
              </button>
            ))}
            <button type="button" onClick={() => setAsking(false)}>
              <X aria-hidden="true" />
              Cancel
            </button>
          </div>
        ) : rating ? (
          <span className={`wt-badge is-${rating.value}`} title={rating.label}>
            <rating.Icon aria-hidden="true" fill={rating.value === "loved" ? "currentColor" : "none"} />
          </span>
        ) : (
          <button type="button" className="wt-round wt-tick" aria-label={`Mark ${title.title} as watched`} title="Watched" onClick={() => setAsking(true)}>
            <Check aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="wt-tile-caption">
        <strong>{label}</strong> {title.title}
      </p>
    </li>
  );
}
