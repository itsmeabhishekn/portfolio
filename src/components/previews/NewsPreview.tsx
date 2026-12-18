"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { loadLatestTop, shortDate } from "@news/lib/data";
import type { NewsItem } from "@news/lib/types";
import { PreviewPanel } from "./PreviewPanel";

type State =
  | { kind: "loading" }
  | { kind: "ready"; day: string; items: NewsItem[] }
  | { kind: "empty" };

/** "What I'm following": the newest digest's top three, read live from Supabase. */
export function NewsPreview() {
  const [state, setState] = useState<State>(() => (getSupabase() ? { kind: "loading" } : { kind: "empty" }));

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    loadLatestTop(supabase)
      .then((top) => {
        if (!cancelled) setState(top && top.items.length ? { kind: "ready", ...top } : { kind: "empty" });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "empty" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <PreviewPanel title="What I'm following" status={state.kind === "ready" ? shortDate(state.day) : ""}>
      {state.kind === "loading" ? (
        <div aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="border-t border-line py-3">
              <div className="h-4 w-3/4 animate-pulse rounded bg-elevated" />
              <div className="mt-2 h-3.5 w-1/2 animate-pulse rounded bg-elevated" />
            </div>
          ))}
        </div>
      ) : state.kind === "empty" ? (
        <p className="border-t border-line pt-3 text-muted">Today&apos;s digest isn&apos;t out yet. It arrives every morning.</p>
      ) : (
        <ol>
          {state.items.map((item) => (
            <li key={item.id} className="border-t border-line py-2.5">
              <a
                href={item.url}
                target="_blank"
                rel="noopener"
                className="block text-[0.9375rem] font-semibold leading-snug underline-offset-4 hover:underline"
              >
                {item.title}
              </a>
              <span className="mt-0.5 flex items-center gap-2 text-sm text-muted">
                <span
                  className="rounded-md px-1.5 py-0.5 text-xs font-semibold"
                  style={{ background: "var(--news-soft)", color: "var(--news-strong)" }}
                >
                  {item.tag}
                </span>
                {item.source}
              </span>
            </li>
          ))}
        </ol>
      )}
    </PreviewPanel>
  );
}
