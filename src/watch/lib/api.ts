import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from "@supabase/supabase-js";
import { ENTRY_COLUMNS, type BrowseQuery, type Entry, type Media, type NewFilm, type Title, type TitleDetails } from "@watch/lib/types";

const PAGE = 1000;

async function call<T>(supabase: SupabaseClient, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("watch-titles", { body });
  if (!error) return data as T;
  if (error instanceof FunctionsFetchError) {
    throw new Error("Film data is unreachable. Check your connection, and that the watch-titles function is deployed.");
  }
  if (error instanceof FunctionsHttpError) {
    const reply = await error.context.json().catch(() => null);
    if (reply?.error) throw new Error(reply.error);
  }
  throw error;
}

export const searchTitles = async (supabase: SupabaseClient, query: string) =>
  (await call<{ titles: Title[] }>(supabase, { action: "search", query })).titles;

export const browseTitles = async (supabase: SupabaseClient, queries: BrowseQuery[]) =>
  (await call<{ titles: Title[] }>(supabase, { action: "browse", queries })).titles;

export const loadDetails = async (supabase: SupabaseClient, items: { media: Media; id: number }[]) =>
  (await call<{ details: TitleDetails[] }>(supabase, { action: "details", items })).details;

/** Films by TMDB id, at most 25 at a time. */
export const loadFilms = async (supabase: SupabaseClient, ids: number[]) =>
  (await call<{ titles: Title[] }>(supabase, { action: "films", ids })).titles;

/** Recent films in a language that can be streamed in India. */
export const loadNewFilms = async (supabase: SupabaseClient, lang: string) =>
  (await call<{ films: NewFilm[] }>(supabase, { action: "new", lang })).films;

/** Every entry; Supabase returns at most 1000 rows at a time. */
export async function loadEntries(supabase: SupabaseClient, userId: string): Promise<Entry[]> {
  const all: Entry[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("watch_entries")
      .select(ENTRY_COLUMNS)
      .eq("user_id", userId)
      .order("media")
      .order("tmdb_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    all.push(...(data as Entry[]));
    if (data.length < PAGE) return all;
  }
}

export async function saveEntry(supabase: SupabaseClient, userId: string, entry: Entry): Promise<void> {
  const { error } = await supabase
    .from("watch_entries")
    .upsert({ ...entry, user_id: userId, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function deleteEntry(supabase: SupabaseClient, userId: string, media: Media, id: number): Promise<void> {
  const { error } = await supabase.from("watch_entries").delete().match({ user_id: userId, media, tmdb_id: id });
  if (error) throw new Error(error.message);
}
