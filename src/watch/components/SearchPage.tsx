"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { factsOf } from "@watch/components/art";
import { FilmRow, Score } from "@watch/components/FilmRow";
import { searchTitles } from "@watch/lib/api";
import { titleKey } from "@watch/lib/engine";
import type { Title } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

const PAUSE_MS = 350;
const MIN_LETTERS = 2;

/** Any film or series, found while you type. */
export function SearchPage({ log, supabase, start, onOpen }: { log: WatchLog; supabase: SupabaseClient | null; start: string; onOpen: (title: Title) => void }) {
  const [query, setQuery] = useState(start);
  const [found, setFound] = useState<{ text: string; titles: Title[]; error?: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const text = query.trim();
  const { pool } = log;

  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    if (text.length < MIN_LETTERS) return;
    let gone = false;
    const timer = setTimeout(async () => {
      try {
        const titles = supabase
          ? await searchTitles(supabase, text)
          : [...pool.values()].map((i) => i.title).filter((t) => t.title.toLowerCase().includes(text.toLowerCase()));
        if (!gone) setFound({ text, titles });
      } catch (error) {
        if (!gone) setFound({ text, titles: [], error: (error as Error).message });
      }
    }, PAUSE_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [pool, supabase, text]);

  const ready = text.length >= MIN_LETTERS ? found : null;
  return (
    <section className="wt-page">
      <h1 className="wt-sr">Search</h1>
      <form className="wt-search" role="search" onSubmit={(e) => { e.preventDefault(); input.current?.blur(); }}>
        <Search aria-hidden="true" />
        <input
          ref={input}
          type="search"
          value={query}
          autoComplete="off"
          enterKeyHint="search"
          aria-label="Search films and series"
          placeholder="Search films and series"
          onChange={(e) => setQuery(e.target.value)}
        />
      </form>
      {ready?.error ? (
        <p role="alert" className="wt-alert">
          {ready.error}
        </p>
      ) : (
        <p className="wt-facts" role="status">
          {!ready
            ? text.length < MIN_LETTERS
              ? "Find any title, then save it or mark it as watched."
              : "Searching…"
            : ready.titles.length === 0
              ? `Nothing found for “${ready.text}”.`
              : ""}
        </p>
      )}
      <ul className="wt-new">
        {(ready?.titles ?? []).map((title) => (
          <FilmRow key={titleKey(title)} title={title} log={log} onOpen={onOpen}>
            <span>{factsOf(title)}</span>
            <Score title={title} />
            {title.overview ? <span className="wt-new-overview">{title.overview}</span> : null}
          </FilmRow>
        ))}
      </ul>
    </section>
  );
}
