"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Rss } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { getSupabase } from "@/lib/supabase/client";
import { dateFromUrl, loadDays, loadItems, longDate, setDateInUrl } from "@news/lib/data";
import { NEWS_TAGS, type DigestDay, type NewsItem, type NewsTag } from "@news/lib/types";
import { DayCalendar } from "@news/components/DayCalendar";
import { StoryCard } from "@news/components/StoryCard";

type DaysState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; days: DigestDay[] };
/** Stories for one day. Anything for a different day than the one shown counts as still loading. */
type ItemsState =
  | { kind: "error"; day: string; message: string }
  | { kind: "ready"; day: string; items: NewsItem[] }
  | null;

const ARCHIVE_PAGE = 14;

export function NewsApp() {
  const supabase = getSupabase();
  const [days, setDays] = useState<DaysState>(
    supabase ? { kind: "loading" } : { kind: "error", message: "The news feed isn't set up on this copy of the site." },
  );
  const [requested, setRequested] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<ItemsState>(null);
  const [tag, setTag] = useState<NewsTag | "All">("All");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [archiveShown, setArchiveShown] = useState(ARCHIVE_PAGE);

  // The address bar holds the day (?date=), so back and forward step through days.
  useEffect(() => {
    const sync = () => setRequested(dateFromUrl());
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    loadDays(supabase)
      .then((list) => !cancelled && setDays({ kind: "ready", days: list }))
      .catch((error: Error) => !cancelled && setDays({ kind: "error", message: error.message }));
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const list = useMemo(() => (days.kind === "ready" ? days.days : []), [days]);
  const newest = list[0]?.day ?? null;
  const current = requested ?? newest;
  const index = current ? list.findIndex((d) => d.day === current) : -1;
  const digest = index >= 0 ? list[index]! : null;
  const older = index >= 0 ? list[index + 1] : undefined;
  const newer = index > 0 ? list[index - 1] : undefined;

  useEffect(() => {
    if (!supabase || !digest) return;
    let cancelled = false;
    const day = digest.day;
    loadItems(supabase, day)
      .then((stories) => !cancelled && setLoaded({ kind: "ready", day, items: stories }))
      .catch((error: Error) => !cancelled && setLoaded({ kind: "error", day, message: error.message }));
    return () => {
      cancelled = true;
    };
  }, [supabase, digest]);

  const go = useCallback(
    (day: string) => {
      setRequested(day);
      setDateInUrl(day === newest ? null : day);
      setTag("All");
      setCalendarOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [newest],
  );

  const items = loaded && loaded.day === digest?.day ? loaded : null;
  const shown = useMemo(() => (items?.kind === "ready" ? items.items : []), [items]);
  const counts = useMemo(() => {
    const byTag = new Map<NewsTag, number>();
    for (const item of shown) byTag.set(item.tag, (byTag.get(item.tag) ?? 0) + 1);
    return byTag;
  }, [shown]);
  const filtered = tag === "All" ? shown : shown.filter((item) => item.tag === tag);

  return (
    <>
      <AppHeader current="news" title="Tech news" />
      <main className="news-page">
        {days.kind === "loading" ? (
          <p className="news-status" role="status">
            Loading the news…
          </p>
        ) : days.kind === "error" ? (
          <p className="news-status" role="alert">
            Couldn&apos;t load the news: {days.message}
          </p>
        ) : !newest ? (
          <p className="news-status">The first digest arrives tomorrow morning at 7:00 IST.</p>
        ) : (
          <div className="news-layout">
            <div className="news-main">
              <nav className="news-daynav" aria-label="Days">
                <button type="button" disabled={!older} onClick={() => older && go(older.day)} className="news-btn">
                  <ChevronLeft aria-hidden="true" />
                  Older
                </button>
                <div className="news-daypick">
                  <button
                    type="button"
                    className="news-btn news-btn-date"
                    aria-expanded={calendarOpen}
                    aria-controls="news-calendar"
                    onClick={() => setCalendarOpen((open) => !open)}
                  >
                    <CalendarDays aria-hidden="true" />
                    {current ? longDate(current) : ""}
                  </button>
                  {calendarOpen && current ? (
                    <div id="news-calendar" className="news-popover">
                      <DayCalendar days={list.map((d) => d.day)} selected={digest?.day ?? newest} onPick={go} />
                    </div>
                  ) : null}
                </div>
                <button type="button" disabled={!newer} onClick={() => newer && go(newer.day)} className="news-btn">
                  Newer
                  <ChevronRight aria-hidden="true" />
                </button>
                {digest && digest.day !== newest ? (
                  <button type="button" className="news-btn news-btn-today" onClick={() => go(newest)}>
                    Latest
                  </button>
                ) : null}
              </nav>

              {!digest ? (
                <p className="news-status">
                  There&apos;s no digest for {current ? longDate(current) : "that day"}.{" "}
                  <button type="button" className="news-link" onClick={() => go(newest)}>
                    Read the latest one
                  </button>
                  .
                </p>
              ) : (
                <>
                  <section className="news-tldr" aria-labelledby="news-tldr-title">
                    <h2 id="news-tldr-title">The day in brief</h2>
                    <p>{digest.tldr}</p>
                    <p className="news-byline">
                      {digest.item_count} stories.{" "}
                      {digest.ai_model
                        ? `Ranked for backend work, summarised by ${digest.ai_model}.`
                        : "Ranked for backend work. No AI summaries this day: each story shows its source's own excerpt."}
                    </p>
                  </section>

                  {!items ? (
                    <p className="news-status" role="status">
                      Loading stories…
                    </p>
                  ) : items.kind === "error" ? (
                    <p className="news-status" role="alert">
                      Couldn&apos;t load the stories: {items.message}
                    </p>
                  ) : (
                    <>
                      <div className="news-filters" role="group" aria-label="Filter by topic">
                        <button type="button" aria-pressed={tag === "All"} onClick={() => setTag("All")}>
                          All <span>{shown.length}</span>
                        </button>
                        {NEWS_TAGS.filter((t) => counts.has(t)).map((t) => (
                          <button key={t} type="button" aria-pressed={tag === t} onClick={() => setTag(t)}>
                            {t} <span>{counts.get(t)}</span>
                          </button>
                        ))}
                      </div>
                      <div className="news-list">
                        {filtered.map((item) => (
                          <StoryCard key={item.id} item={item} />
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

            <aside className="news-archive" aria-labelledby="news-archive-title">
              <h2 id="news-archive-title">Past days</h2>
              <ol>
                {list.slice(0, archiveShown).map((d) => (
                  <li key={d.day}>
                    <button
                      type="button"
                      onClick={() => go(d.day)}
                      aria-current={d.day === digest?.day ? "date" : undefined}
                      className="news-archive-day"
                    >
                      <strong>{longDate(d.day)}</strong>
                      <span>{d.tldr}</span>
                    </button>
                  </li>
                ))}
              </ol>
              {list.length > archiveShown ? (
                <button type="button" className="news-btn" onClick={() => setArchiveShown((n) => n + ARCHIVE_PAGE)}>
                  Show older days
                </button>
              ) : null}
              <p className="news-archive-note">
                <Rss aria-hidden="true" />A new digest every morning at 7:00 IST.
              </p>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}
