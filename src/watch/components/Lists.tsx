"use client";

import { useEffect, useState } from "react";
import { Check, ChevronLeft, Info } from "lucide-react";
import { Poster, RATINGS } from "@watch/components/art";
import { Ask } from "@watch/components/FilmRow";
import { titleKey } from "@watch/lib/engine";
import { bareTitle, LISTS, type FilmList } from "@watch/lib/lists";
import type { Entry, Title } from "@watch/lib/types";
import { isWanted } from "@watch/lib/unwanted";
import { CARD_POSTERS, type Catalog } from "@watch/lib/useCatalog";
import type { WatchLog } from "@watch/lib/useWatchLog";

type Item = { title: Title; label: string };

const entryOf = (log: WatchLog, title: Title) => log.entries.get(titleKey(title));

/** A list's films, as far as they are loaded. Superheroes stay out, except those already watched: they count. */
function itemsOf(list: FilmList, { titles, best }: Catalog, log: WatchLog): Item[] {
  return "rows" in list
    ? list.rows.map((row) => ({ title: titles.get(row[0]) ?? bareTitle(row), label: String(row[3] ?? row[2]) }))
    : (best[list.id] ?? []).filter((t) => isWanted(t) || entryOf(log, t)?.state === "seen").map((title, i) => ({ title, label: String(i + 1) }));
}

/** All the lists as cards, with how far you are in each. */
export function ListCards({ log, catalog, onPick }: { log: WatchLog; catalog: Catalog; onPick: (id: string) => void }) {
  const { loadCards } = catalog;
  useEffect(() => loadCards(), [loadCards]);
  return (
    <>
      <h1 className="wt-sr">Lists</h1>
      <ul className="wt-cards-list">
        {LISTS.map((list) => {
          const items = itemsOf(list, catalog, log);
          const seen = items.filter(({ title }) => entryOf(log, title)?.state === "seen").length;
          return (
            <li key={list.id}>
              <button type="button" onClick={() => onPick(list.id)}>
                <span className="wt-fan" aria-hidden="true">
                  {items.slice(0, CARD_POSTERS).map(({ title }) => (
                    <Poster key={`${title.id} ${title.poster}`} title={title} />
                  ))}
                </span>
                <span className="wt-fan-text">
                  <strong>{list.heading}</strong>
                  <span>{items.length ? `${seen} of ${items.length} watched` : catalog.errors[list.id] ? "Could not be loaded" : "Loading…"}</span>
                  <span className="wt-meter" aria-hidden="true">
                    <span style={{ transform: `scaleX(${items.length ? seen / items.length : 0})` }} />
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** One list, to work through and tick off. */
export function ListPage({ id, log, catalog, onOpen, onPick, onBack }: {
  id: string;
  log: WatchLog;
  catalog: Catalog;
  onOpen: (title: Title, note?: string) => void;
  onPick: (id: string) => void;
  onBack: () => void;
}) {
  const { errors, loadList } = catalog;
  const list = LISTS.find((l) => l.id === id) ?? LISTS[0];
  const [hideSeen, setHideSeen] = useState(false);
  const [about, setAbout] = useState(false);
  useEffect(() => void loadList(list), [list, loadList]);

  const items = itemsOf(list, catalog, log);
  const isSeen = ({ title }: Item) => entryOf(log, title)?.state === "seen";
  const seen = items.filter(isSeen).length;
  const shown = hideSeen ? items.filter((item) => !isSeen(item)) : items;
  const error = errors[list.id];

  return (
    <section className="wt-page is-list">
      <div className="wt-list-head">
        <button type="button" className="wt-round is-bare" aria-label="All lists" onClick={onBack}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <h1>{list.heading}</h1>
        <button type="button" className="wt-round is-bare" aria-label="About this list" aria-expanded={about} onClick={() => setAbout(!about)}>
          <Info aria-hidden="true" />
        </button>
      </div>
      {about ? (
        <p className="wt-lead">
          {list.about}
          {list.source ? (
            <>
              {" "}
              Source: <a href={list.source.url}>{list.source.name}</a>.
            </>
          ) : null}
        </p>
      ) : null}

      <div className="wt-list-bar">
        <div className="wt-chips is-scroll" role="group" aria-label="List">
          {LISTS.map((l) => (
            <button
              key={l.id}
              type="button"
              className="wt-chip"
              aria-pressed={l === list}
              // The open list's button may start off the screen.
              ref={l === list ? showChip : undefined}
              onClick={() => onPick(l.id)}
            >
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
      </div>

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

      <ul key={list.id} className="wt-posters">
        {shown.map(({ title, label }) => (
          <ListTile key={titleKey(title)} title={title} label={label} entry={entryOf(log, title)} log={log} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  );
}

/** Scrolls only the row of buttons, never the page. */
function showChip(chip: HTMLButtonElement | null) {
  const row = chip?.parentElement;
  if (chip && row) row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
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
          <Ask
            name={title.title}
            onCancel={() => setAsking(false)}
            onRate={(value) => {
              setAsking(false);
              log.answer(title, value);
            }}
          />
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
