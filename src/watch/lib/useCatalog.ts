"use client";

import { useCallback, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { browseTitles, loadFilms, loadNewFilms } from "@watch/lib/api";
import { demoBest, demoNewFilms } from "@watch/lib/demo-data";
import { titleKey } from "@watch/lib/engine";
import { LISTS, type FilmList } from "@watch/lib/lists";
import { isWanted } from "@watch/lib/unwanted";
import type { NewFilm, Title } from "@watch/lib/types";

const FILMS_PER_CALL = 25;
export const CARD_POSTERS = 3;

export const NEW_LANGS = [
  { id: "ml", label: "Malayalam" },
  { id: "ta", label: "Tamil" },
  { id: "hi", label: "Hindi" },
  { id: "en", label: "English" },
] as const;

/** New films and the lists, loaded when their page first opens and kept for this visit. */
export function useCatalog(supabase: SupabaseClient | null, today: string) {
  const [newFilms, setNewFilms] = useState<Record<string, NewFilm[]>>({});
  const [titles, setTitles] = useState<ReadonlyMap<number, Title>>(new Map());
  const [best, setBest] = useState<Record<string, Title[]>>({});
  /** What went wrong, by what was being loaded. */
  const [errors, setErrors] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());

  /** Runs once for each key, until it fails; then it can be tried again. */
  const once = useCallback(async (key: string, work: () => Promise<void>) => {
    if (asked.current.has(key)) return;
    asked.current.add(key);
    setErrors((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key)));
    try {
      await work();
    } catch (error) {
      asked.current.delete(key);
      setErrors((all) => ({ ...all, [key]: (error as Error).message }));
    }
  }, []);

  const loadNew = useCallback(
    () =>
      once("new", async () => {
        // One language after the other: each is up to 19 requests to TMDB.
        for (const { id } of NEW_LANGS) {
          const found = supabase ? await loadNewFilms(supabase, id) : demoNewFilms(id, today);
          setNewFilms((all) => ({ ...all, [id]: found.filter((f) => isWanted(f.title)) }));
        }
      }),
    [once, supabase, today],
  );

  const loadList = useCallback(
    (list: FilmList) =>
      once(list.id, async () => {
        if ("rows" in list) {
          if (!supabase) return;
          for (let from = 0; from < list.rows.length; from += FILMS_PER_CALL) {
            const found = await loadFilms(supabase, list.rows.slice(from, from + FILMS_PER_CALL).map(([id]) => id));
            setTitles((all) => new Map([...all, ...found.map((t) => [t.id, t] as const)]));
          }
          return;
        }
        const queries = Array.from({ length: list.pages }, (_, i) => ({ media: "movie" as const, page: i + 1, ...list.best }));
        const found = supabase ? await browseTitles(supabase, queries) : demoBest(list.best);
        // A film can move between pages while they load.
        setBest((all) => ({ ...all, [list.id]: [...new Map(found.filter(isWanted).map((t) => [titleKey(t), t])).values()] }));
      }),
    [once, supabase],
  );

  /** Enough for the cards: three posters of each published list, and the lists TMDB makes. */
  const loadCards = useCallback(() => {
    void once("cards", async () => {
      const ids = LISTS.flatMap((l) => ("rows" in l ? l.rows.slice(0, CARD_POSTERS).map(([id]) => id) : []));
      const found = supabase ? await loadFilms(supabase, ids) : [];
      setTitles((all) => new Map([...all, ...found.map((t) => [t.id, t] as const)]));
    });
    for (const list of LISTS) if ("best" in list) void loadList(list);
  }, [loadList, once, supabase]);

  return { newFilms, titles, best, errors, loadNew, loadList, loadCards };
}

export type Catalog = ReturnType<typeof useCatalog>;
