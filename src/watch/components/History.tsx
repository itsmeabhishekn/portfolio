"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Poster, RATINGS } from "@watch/components/art";
import { dateText } from "@watch/components/Editor";
import { Tile } from "@watch/components/Row";
import { searchTitles } from "@watch/lib/api";
import { buildTaste, entryKey, lastViewing, titleKey } from "@watch/lib/engine";
import { GENRE_NAMES } from "@watch/lib/genres";
import type { Entry, Title, Viewing } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

export function History({ log, supabase, onOpen }: { log: WatchLog; supabase: SupabaseClient | null; onOpen: (title: Title, note?: string) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ query: string; titles: Title[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  const text = query.trim().toLowerCase();
  const seen = useMemo(() => [...log.entries.values()].filter((e) => e.state === "seen"), [log.entries]);
  const years = useMemo(() => {
    const groups = new Map<string, { entry: Entry; last: Viewing }[]>();
    const rows = seen.flatMap((entry) => {
      const last = lastViewing(entry);
      return last && entry.meta.title.toLowerCase().includes(text) ? [{ entry, last }] : [];
    });
    rows.sort((a, b) => b.last.on.localeCompare(a.last.on) || a.entry.meta.title.localeCompare(b.entry.meta.title));
    for (const row of rows) {
      const year = row.last.on.slice(0, 4);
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

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!text) return;
    setSearching(true);
    setError("");
    try {
      const titles = supabase
        ? await searchTitles(supabase, query.trim())
        : [...log.pool.values()].map((i) => i.title).filter((t) => t.title.toLowerCase().includes(text));
      setResults({ query: query.trim(), titles });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  }

  const found = results?.titles.filter((t) => log.entries.get(titleKey(t))?.state !== "seen") ?? [];

  return (
    <section className="wt-page">
      <div className="wt-history-head">
        <h1>History</h1>
        <dl className="wt-stats">
          {stats.map(([value, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <form className="wt-search" role="search" onSubmit={(e) => void search(e)}>
        <Search aria-hidden="true" />
        <input
          type="search"
          value={query}
          autoComplete="off"
          enterKeyHint="search"
          aria-label="Find in your history, or add a title"
          placeholder="Find or add a title"
          onChange={(e) => {
            setQuery(e.target.value);
            setResults(null);
          }}
        />
        <button type="submit" className="wt-btn is-solid" disabled={searching || !text}>
          {searching ? "Searching…" : "Search all titles"}
        </button>
      </form>
      {error ? (
        <p role="alert" className="wt-alert">
          {error}
        </p>
      ) : null}

      {results ? (
        <section className="wt-year">
          <h2>{found.length ? "Not in your history" : `Nothing else found for “${results.query}”`}</h2>
          <ul className="wt-posters">
            {found.map((title) => (
              <Tile key={titleKey(title)} title={title} caption={[title.title, title.released.slice(0, 4)].filter(Boolean).join(", ")} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      ) : null}

      {years.length === 0 && !results ? (
        <section className="wt-empty">
          <h2>{text ? "Not in your history" : "No history yet"}</h2>
          <p>{text ? "Press “Search all titles” to add it." : "Answer a few cards in “Seen it?” and it fills up by itself."}</p>
        </section>
      ) : null}

      <div className="wt-years">
      {years.map(([year, rows]) => (
        <section key={year} className="wt-year">
          <h2>
            {year} <span>{rows.length}</span>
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
                      aria-label={`${entry.meta.title}. ${rating?.label}, watched ${dateText(last)}`}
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
                          Watched {dateText(last)}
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
    </section>
  );
}
