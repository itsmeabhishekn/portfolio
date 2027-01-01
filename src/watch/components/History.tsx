"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Poster, RATINGS } from "@watch/components/art";
import { watchedText } from "@watch/components/Editor";
import { buildTaste, entryKey, lastViewing } from "@watch/lib/engine";
import { GENRE_NAMES } from "@watch/lib/genres";
import type { Entry, Title, Viewing } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

/** Titles without a date sort last. */
const dayOf = (v: Viewing | null) => v?.on ?? "";

export function History({ log, onOpen, onSearch }: { log: WatchLog; onOpen: (title: Title, note?: string) => void; onSearch: (query: string) => void }) {
  const [query, setQuery] = useState("");

  const text = query.trim().toLowerCase();
  const seen = useMemo(() => [...log.entries.values()].filter((e) => e.state === "seen"), [log.entries]);
  const years = useMemo(() => {
    const groups = new Map<string, { entry: Entry; last: Viewing | null }[]>();
    const rows = seen.flatMap((entry) => {
      const last = lastViewing(entry);
      return entry.meta.title.toLowerCase().includes(text) ? [{ entry, last }] : [];
    });
    rows.sort((a, b) => dayOf(b.last).localeCompare(dayOf(a.last)) || a.entry.meta.title.localeCompare(b.entry.meta.title));
    for (const row of rows) {
      const year = dayOf(row.last).slice(0, 4);
      groups.set(year, [...(groups.get(year) ?? []), row]);
    }
    return [...groups];
  }, [seen, text]);

  const favourite = useMemo(() => {
    const [best] = [...buildTaste(seen).genres].filter(([id]) => GENRE_NAMES[id]).sort((a, b) => b[1] - a[1]);
    return best && best[1] > 0 ? GENRE_NAMES[best[0]] : null;
  }, [seen]);
  const stats = [
    [seen.filter((e) => e.media === "movie").length, "films"],
    [seen.filter((e) => e.media === "tv").length, "series"],
    [seen.filter((e) => e.rating === "loved").length, "loved"],
    [favourite, "favourite genre"],
  ].filter(([value]) => value);

  return (
    <>
      <h1 className="wt-sr">History</h1>
      <div className="wt-history-head">
        <dl className="wt-stats">
          {stats.map(([value, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <form className="wt-search" role="search" onSubmit={(e) => {
          e.preventDefault();
          onSearch(query.trim());
        }}>
        <Search aria-hidden="true" />
        <input
          type="search"
          value={query}
          autoComplete="off"
          enterKeyHint="search"
          aria-label="Find in your history"
          placeholder="Find in your history"
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="wt-btn is-solid" disabled={!text}>
          Search all titles
        </button>
      </form>
      {years.length === 0 ? (
        <section className="wt-empty">
          <h2>{text ? "Not in your history" : "No history yet"}</h2>
          <p>{text ? "Press “Search all titles” to add it." : "Answer a few cards in “Seen it?” and it fills up by itself."}</p>
        </section>
      ) : null}

      <div className="wt-years">
      {years.map(([year, rows]) => (
        <section key={year} className="wt-year">
          <h2>
            {year || "No date"} <span>{rows.length}</span>
          </h2>
          <ul className="wt-posters">
            {rows.map(({ entry, last }) => {
              const rating = RATINGS.find((r) => r.value === entry.rating);
              const count = entry.viewings.length;
              return (
                <li key={entryKey(entry)} className="wt-tile">
                  <div className="wt-tile-lift">
                    <button
                      type="button"
                      className="wt-tile-open"
                      aria-label={`${entry.meta.title}. ${rating?.label}, ${watchedText(last)}`}
                      onClick={() => onOpen(entry.meta)}
                    >
                      <Poster title={entry.meta} />
                      {rating ? (
                        <span className={`wt-badge is-${rating.value}`} title={rating.label}>
                          <rating.Icon aria-hidden="true" fill={rating.value === "loved" ? "currentColor" : "none"} />
                        </span>
                      ) : null}
                      <span className="wt-tile-info" aria-hidden="true">
                        <strong>{entry.meta.title}</strong>
                        <span>
                          {watchedText(last)}
                          {count > 1 ? `, ${count} times` : ""}
                        </span>
                      </span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      </div>
    </>
  );
}
