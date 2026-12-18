import type { SupabaseClient } from "@supabase/supabase-js";
import type { DayDetails, DigestDay, NewsItem, Rejected } from "@news/lib/types";

const ITEM_COLUMNS =
  "id, rank, section, title, url, source, published_at, summary, why_it_matters, interview_angle, tag, terms, points, comments, comments_url";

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
  return ((data ?? []) as NewsItem[]).map((item) => ({
    ...item,
    section: item.section ?? "field",
    terms: Array.isArray(item.terms) ? item.terms : [],
  }));
}

/** The radar and the left-out list for one day. */
export async function loadDetails(supabase: SupabaseClient, day: string): Promise<DayDetails> {
  const { data, error } = await supabase.from("news_digests").select("radar, rejected").eq("day", day).maybeSingle();
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as { radar?: DayDetails["radar"]; rejected?: Rejected[] };
  return { radar: row.radar ?? null, rejected: Array.isArray(row.rejected) ? row.rejected : [] };
}

/** The newest day's top stories, for the card on the home page: your field and AI, not Talk of the day. */
export async function loadLatestTop(supabase: SupabaseClient, count = 3): Promise<{ day: string; items: NewsItem[] } | null> {
  const { data, error } = await supabase.from("news_digests").select("day").order("day", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  const day = (data?.[0] as { day: string } | undefined)?.day;
  if (!day) return null;
  const items = await loadItems(supabase, day);
  return { day, items: items.filter((item) => item.section !== "talk").slice(0, count) };
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export const formatUsd = (n: number) => usd.format(n);
export const formatInr = (n: number) => inr.format(n);
/** 1.2M, 36K. */
export const formatCompact = (n: number) => compact.format(n);

/** Dollars per million tokens, without trailing zeros: 0.08, 0.042, 3.2. */
const perMillion = (n: number) => `$${Number(n.toFixed(n < 0.1 ? 3 : 2))}`;

/** "$0.08 in / $0.24 out" per million tokens, or "Free". */
export function formatPrice(input: number | null, output: number | null): string {
  if (input == null || output == null) return "Price varies";
  if (input === 0 && output === 0) return "Free";
  return `${perMillion(input)} in / ${perMillion(output)} out per 1M tokens`;
}

/** "1M context", "128K context". */
export function formatContext(tokens: number | null): string {
  return tokens ? `${compact.format(tokens)} context` : "";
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
