"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { browseTitles, deleteEntry, loadDetails, loadEntries, saveEntry } from "@watch/lib/api";
import { demoDetails, demoEntries, demoPool } from "@watch/lib/demo-data";
import {
  addToPool,
  entryKey,
  nextBrowse,
  pickSeeds,
  staleEntries,
  titleKey,
  withoutGuess,
  type Pool,
} from "@watch/lib/engine";
import type { Entry, Rating, Title, TitleDetails, Viewing } from "@watch/lib/types";
import { isWanted } from "@watch/lib/unwanted";

const SEEDS_PER_ROUND = 8;
/** Away for longer than this, the entries are loaded again. */
const AWAY_MS = 5000;

/** "pass" is the Skip button: no answer, but the question is not asked again. */
export type Answer = Rating | "want" | "unseen" | "skip" | "pass";
/** The last answer, so it can be corrected or undone. `before` is null for a new title. */
export type LastAnswer = { key: string; before: Entry | null };

const blank = (title: Title): Entry => ({
  media: title.media,
  tmdb_id: title.id,
  state: "unseen",
  rating: null,
  viewings: [],
  seasons_seen: null,
  snoozed_until: null,
  muted: false,
  picked_at: null,
  meta: title,
  meta_at: new Date().toISOString(),
});

/**
 * The entries and the pool of candidate titles for one account. Mount it with a
 * new key to switch account. Without `supabase` (the demo) it runs on sample
 * data in memory and saves nothing.
 */
export function useWatchLog(supabase: SupabaseClient | null, userId: string, today: string) {
  const demo = !supabase;
  const [entries, setEntries] = useState<ReadonlyMap<string, Entry>>(
    () => new Map(demo ? demoEntries(today).map((e) => [entryKey(e), e]) : []),
  );
  const [pool, setPool] = useState<Pool>(() => (demo ? new Map([...demoPool()].filter(([, i]) => isWanted(i.title))) : new Map()));
  const [loaded, setLoaded] = useState(demo);
  /** Suggestions: "loading" until the first round is in, so they do not jump about. */
  const [fetching, setFetching] = useState(false);
  const [rounds, setRounds] = useState(0);
  /** Rounds in a row that brought nothing new. */
  const [dryRounds, setDryRounds] = useState(0);
  const [message, setMessage] = useState("");
  const [poolError, setPoolError] = useState("");
  const [last, setLast] = useState<LastAnswer | null>(null);
  /** Titles answered in this visit, oldest first, so the questions keep changing subject. */
  const [recent, setRecent] = useState<readonly string[]>([]);
  /** New for each visit: it shuffles the questions and the rows. */
  const [seed] = useState(() => String(Math.random()));

  // The newest entries, for work that finishes after several quick taps.
  const latest = useRef(entries);
  const seeded = useRef(new Set<string>());
  const opened = useRef(new Map<string, Promise<TitleDetails>>());
  const busy = useRef(false);
  /** Saves run one after another, so quick changes to a title land in order. */
  const saves = useRef<Promise<unknown>>(Promise.resolve());

  const show = useCallback((next: ReadonlyMap<string, Entry>) => {
    latest.current = next;
    setEntries(next);
  }, []);

  const reload = useCallback(async () => {
    if (!supabase) return;
    const rows = await loadEntries(supabase, userId);
    show(new Map(rows.map((e) => [entryKey(e), withoutGuess(e)])));
  }, [show, supabase, userId]);

  // Answers given on another device, or in another tab, count here too once this one is looked at again.
  useEffect(() => {
    if (!supabase) return;
    let hiddenAt = 0;
    const refresh = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      if (!hiddenAt || Date.now() - hiddenAt < AWAY_MS) return;
      hiddenAt = 0;
      // After the saves that are still on their way.
      saves.current = saves.current.then(async () => {
        const before = latest.current;
        try {
          const rows = await loadEntries(supabase, userId);
          // An answer given meanwhile wins; the next return tries again.
          if (latest.current === before) show(new Map(rows.map((e) => [entryKey(e), withoutGuess(e)])));
        } catch {
          // Offline: what is here stays.
        }
      });
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [show, supabase, userId]);

  /** Shows the change at once, then saves it. A failed save is taken back, unless the title changed again since. */
  const put = useCallback(
    (key: string, entry: Entry | null) => {
      const old = latest.current.get(key);
      const next = new Map(latest.current);
      if (entry) next.set(key, entry);
      else next.delete(key);
      show(next);
      if (!supabase) return;
      saves.current = saves.current.then(async () => {
        try {
          if (entry) await saveEntry(supabase, userId, entry);
          else if (old) await deleteEntry(supabase, userId, old.media, old.tmdb_id);
        } catch (error) {
          setMessage(`That change was not saved: ${(error as Error).message}`);
          if (latest.current.get(key) !== (entry ?? undefined)) return;
          const back = new Map(latest.current);
          if (old) back.set(key, old);
          else back.delete(key);
          show(back);
        }
      });
    },
    [show, supabase, userId],
  );

  /** Fresh TMDB data: updates the stored title and adds its related titles to the pool. */
  const absorb = useCallback(
    (details: TitleDetails[], titles: Title[] = []) => {
      for (const { title } of details) {
        const key = titleKey(title);
        const entry = latest.current.get(key);
        if (!entry) continue;
        // Marked as seen before the season count was known: that meant all of it.
        const seasons_seen =
          entry.state === "seen" && entry.media === "tv" ? (entry.seasons_seen ?? title.seasons ?? null) : entry.seasons_seen;
        put(key, { ...entry, seasons_seen, meta: title, meta_at: new Date().toISOString() });
      }
      setPool((p) =>
        addToPool(
          p,
          titles.filter(isWanted),
          details.map((d) => ({ from: titleKey(d.title), items: d.related.filter((r) => isWanted(r.title)) })),
        ),
      );
    },
    [put],
  );

  const fetchMore = useCallback(async () => {
    if (!supabase || busy.current) return;
    busy.current = true;
    setFetching(true);
    setPoolError("");
    try {
      const all = [...latest.current.values()];
      const seeds = pickSeeds(all, seeded.current, SEEDS_PER_ROUND, Math.random);
      const stale = staleEntries(all, Date.now(), 10 - seeds.length).filter((e) => !seeds.includes(e));
      const items = [...seeds, ...stale].map((e) => ({ media: e.media, id: e.tmdb_id }));
      const [titles, details] = await Promise.all([
        browseTitles(supabase, nextBrowse(all, rounds, today)),
        items.length ? loadDetails(supabase, items) : [],
      ]);
      for (const seed of seeds) seeded.current.add(entryKey(seed));
      absorb(details, titles);
      const found = [...titles, ...details.flatMap((d) => d.related.map((r) => r.title))];
      const fresh = found.some((t) => !pool.has(titleKey(t)) && !latest.current.has(titleKey(t)));
      setDryRounds((n) => (fresh ? 0 : n + 1));
      setRounds((r) => r + 1);
    } catch (error) {
      setPoolError((error as Error).message);
    } finally {
      busy.current = false;
      setFetching(false);
    }
  }, [absorb, pool, rounds, supabase, today]);

  const start = useCallback(async () => {
    try {
      await reload();
      setLoaded(true);
    } catch (error) {
      setPoolError((error as Error).message);
    }
  }, [reload]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state changes only after the request
    void start();
  }, [start]);

  /** Trailer, cast and related titles for the details view, kept for this visit. */
  const details = useCallback(
    (title: Title): Promise<TitleDetails> => {
      const key = titleKey(title);
      const known = opened.current.get(key);
      if (known) return known;
      const loading = supabase
        ? loadDetails(supabase, [{ media: title.media, id: title.id }]).then(([found]) => {
            if (!found) throw new Error("TMDB has no details for this title.");
            return found;
          })
        : Promise.resolve(demoDetails(title));
      opened.current.set(key, loading);
      loading.catch(() => opened.current.delete(key));
      return loading;
    },
    [supabase],
  );

  /** A title was just marked as seen: learn from it while the next question is open. */
  const learnFrom = useCallback(
    async (title: Title) => {
      const key = titleKey(title);
      if (!supabase || seeded.current.has(key)) return;
      seeded.current.add(key);
      try {
        absorb([await details(title)]);
      } catch {
        // Only makes later suggestions weaker; the next round tries again.
        seeded.current.delete(key);
      }
    },
    [absorb, details, supabase],
  );

  /** `viewing` is when it was watched, if that is known. */
  const answer = useCallback(
    (title: Title, value: Answer, viewing?: Viewing) => {
      const key = titleKey(title);
      const before = latest.current.get(key) ?? null;
      const old = before ?? blank(title);
      // On a title that is not seen, `muted` only says that it was skipped. Any answer ends that.
      const entry = old.state === "seen" ? old : { ...old, muted: false };
      if (value === "pass") {
        put(key, { ...entry, state: "unseen", rating: null, viewings: [], seasons_seen: null, picked_at: null, muted: true });
      } else if (value === "want" || value === "unseen" || value === "skip") {
        put(key, { ...entry, state: value, rating: null, viewings: [], seasons_seen: null, picked_at: null });
      } else {
        // Without a date given, none is stored.
        const viewings = viewing ? [...entry.viewings, viewing] : entry.viewings;
        put(key, {
          ...entry,
          state: "seen",
          rating: value,
          viewings,
          seasons_seen: title.media === "tv" ? (entry.seasons_seen ?? entry.meta.seasons ?? null) : null,
          picked_at: null,
          snoozed_until: null,
        });
        void learnFrom(title);
      }
      setLast({ key, before });
      if (!before) setRecent((all) => [...all, key]);
    },
    [learnFrom, put],
  );

  /** Any other change to a stored title. */
  const change = useCallback(
    (key: string, patch: Partial<Entry>) => {
      const entry = latest.current.get(key);
      if (entry) put(key, { ...entry, ...patch });
    },
    [put],
  );

  /** "I’ll watch this": a later visit asks how it was. */
  const pick = useCallback(
    (title: Title) => {
      const key = titleKey(title);
      const before = latest.current.get(key) ?? null;
      const entry = before ?? blank(title);
      put(key, { ...entry, ...(entry.state === "seen" ? {} : { state: "want", muted: false }), picked_at: new Date().toISOString() });
      setLast({ key, before });
    },
    [put],
  );

  const undo = useCallback(() => {
    if (last) {
      put(last.key, last.before);
      if (!last.before) setRecent((all) => all.filter((key) => key !== last.key));
    }
    setLast(null);
  }, [last, put]);

  const remove = useCallback(
    (key: string) => {
      const before = latest.current.get(key) ?? null;
      put(key, null);
      setLast(before ? { key, before } : null);
    },
    [put],
  );

  return {
    entries,
    pool,
    loaded,
    fetching,
    /** At least one round of suggestions is in. */
    poolReady: demo || rounds > 0,
    canFetch: !demo && dryRounds < 3,
    message,
    poolError,
    last,
    recent,
    seed,
    setMessage,
    clearLast: () => setLast(null),
    fetchMore,
    start,
    answer,
    details,
    change,
    pick,
    undo,
    remove,
  };
}

export type WatchLog = ReturnType<typeof useWatchLog>;
