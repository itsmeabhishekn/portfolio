import type { SupabaseClient } from "@supabase/supabase-js";
import type { Digest, DigestDay, NewsItem } from "@news/lib/types";

const ITEM_COLUMNS =
  "id, rank, title, url, source, published_at, summary, why_it_matters, interview_angle, tag, terms, points, comments, comments_url";

/** Every saved day, newest first. A year is about 30 KB, so it loads in one go. */
export async function loadDays(supabase: SupabaseClient): Promise<DigestDay[]> {
  const { data, error } = await supabase
    .from("news_digests")
    .select("day, tldr, item_count, ai_model")
    .order("day", { ascending: false })
    .limit(400);
  if (error) throw new Error(error.message);
  return (data ?? []) as DigestDay[];
}

export async function loadItems(supabase: SupabaseClient, day: string): Promise<NewsItem[]> {
  const { data, error } = await supabase.from("news_items").select(ITEM_COLUMNS).eq("day", day).order("rank");
  if (error) throw new Error(error.message);
  return ((data ?? []) as NewsItem[]).map((item) => ({ ...item, terms: Array.isArray(item.terms) ? item.terms : [] }));
}

export async function loadDigest(supabase: SupabaseClient, day: DigestDay): Promise<Digest> {
  return { ...day, items: await loadItems(supabase, day.day) };
}

/** The newest day's top stories, for the card on the home page. */
export async function loadLatestTop(supabase: SupabaseClient, count = 3): Promise<{ day: string; items: NewsItem[] } | null> {
  const { data, error } = await supabase.from("news_digests").select("day").order("day", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  const day = (data?.[0] as { day: string } | undefined)?.day;
  if (!day) return null;
  const items = await loadItems(supabase, day);
  return { day, items: items.slice(0, count) };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** ?date=YYYY-MM-DD from the address bar, or null. */
export function dateFromUrl(): string | null {
  const value = new URLSearchParams(window.location.search).get("date");
  return value && DAY.test(value) ? value : null;
}

/** Puts the day in the address bar (or takes it out for the newest day), so it can be shared. */
export function setDateInUrl(day: string | null): void {
  const url = new URL(window.location.href);
  if (day) url.searchParams.set("date", day);
  else url.searchParams.delete("date");
  window.history.pushState(null, "", url);
}

/** "Friday, 18 December 2026" for a YYYY-MM-DD day, read as a calendar date. */
export function longDate(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function shortDate(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** Host name for "from example.com" under a story. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
