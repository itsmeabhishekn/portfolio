import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SourceReport } from "./sources/index.ts";
import type { Digest } from "./types.ts";

/** Service-role client. Bypasses RLS: only ever used in the GitHub Action. */
export function createServiceClient(url: string, serviceKey: string): SupabaseClient {
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function digestExists(db: SupabaseClient, day: string): Promise<boolean> {
  const { data, error } = await db.from("news_digests").select("day").eq("day", day).maybeSingle();
  if (error) throw new Error(`check digest: ${error.message}`);
  return Boolean(data);
}

/** The rows news_save_digest expects, in rank order. */
export function itemRows(digest: Digest) {
  return digest.items.map((item, i) => ({
    rank: i + 1,
    title: item.title,
    url: item.url,
    source: item.source,
    published_at: item.publishedAt,
    excerpt: item.excerpt,
    summary: item.summary,
    why_it_matters: item.whyItMatters,
    interview_angle: item.interviewAngle,
    tag: item.tag,
    terms: item.terms,
    score: item.score,
    points: item.points ?? null,
    comments: item.comments ?? null,
    comments_url: item.commentsUrl ?? null,
  }));
}

export async function saveDigest(db: SupabaseClient, digest: Digest, sources: SourceReport[]): Promise<number> {
  const { data, error } = await db.rpc("news_save_digest", {
    p_day: digest.day,
    p_tldr: digest.tldr,
    p_ai_model: digest.aiModel,
    p_sources: sources,
    p_items: itemRows(digest),
  });
  if (error) throw new Error(`save digest: ${error.message}`);
  return data as number;
}
