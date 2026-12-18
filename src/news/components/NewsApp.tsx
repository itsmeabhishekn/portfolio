"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Rss } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { getSupabase } from "@/lib/supabase/client";
import { dateFromUrl, loadDays, loadDetails, loadItems, longDate, setDateInUrl } from "@news/lib/data";
import type { DayDetails, DigestDay, NewsItem, NewsSection } from "@news/lib/types";
import { DayCalendar } from "@news/components/DayCalendar";
import { LeftOut, RadarPanels, Ticker } from "@news/components/RadarPanels";
import { StoryCard } from "@news/components/StoryCard";

type DaysState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; days: DigestDay[] };
/** One day's stories and radar. Anything for a different day than the one shown counts as still loading. */
type DayState =
  | { kind: "error"; day: string; message: string }
  | ({ kind: "ready"; day: string; items: NewsItem[] } & DayDetails)
  | null;

const ARCHIVE_PAGE = 14;

const SECTIONS: { id: NewsSection; title: string; anchor: string; empty: string }[] = [
  { id: "field", title: "Your field", anchor: "field", empty: "Nothing in backend, cloud or security was strong enough today." },
  { id: "ai", title: "AI radar", anchor: "ai", empty: "No AI story was strong enough today. The model data below is still current." },
  { id: "talk", title: "Talk of the day", anchor: "talk", empty: "No big story everyone is talking about today." },
];

export function NewsApp() {
  const supabase = getSupabase();
  const [days, setDays] = useState<DaysState>(
    supabase ? { kind: "loading" } : { kind: "error", message: "The news feed isn't set up on this copy of the site." },
  );
  const [requested, setRequested] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<DayState>(null);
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
    Promise.all([loadItems(supabase, day), loadDetails(supabase, day)])
      .then(([items, details]) => !cancelled && setLoaded({ kind: "ready", day, items, ...details }))
      .catch((error: Error) => !cancelled && setLoaded({ kind: "error", day, message: error.message }));
    return () => {
      cancelled = true;
    };
  }, [supabase, digest]);

  const go = useCallback(
    (day: string) => {
      setRequested(day);
      setDateInUrl(day === newest ? null : day);
      setCalendarOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [newest],
  );

  const dayState = loaded && loaded.day === digest?.day ? loaded : null;
  const ready = dayState?.kind === "ready" ? dayState : null;
  const bySection = useMemo(() => {
    const map = new Map<NewsSection, NewsItem[]>(SECTIONS.map((s) => [s.id, []]));
    for (const item of ready?.items ?? []) map.get(item.section)?.push(item);
    return map;
  }, [ready]);
  // Digests from before sections existed have no radar; show their sections only if they have stories.
  const sections = SECTIONS.filter((s) => (bySection.get(s.id)?.length ?? 0) > 0 || ready?.radar);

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
                    {ready?.radar ? <Ticker market={ready.radar.market} /> : null}
                    <p className="news-byline">
                      {digest.item_count} {digest.item_count === 1 ? "story" : "stories"}.{" "}
                      {digest.ai_model
                        ? `Picked and summarised by ${digest.ai_model}: only stories it judged solid.`
                        : "No AI judging this day: picked by keyword score, each with its source's own excerpt."}
                    </p>
                  </section>

                  {!dayState ? (
                    <p className="news-status" role="status">
                      Loading stories…
                    </p>
                  ) : dayState.kind === "error" ? (
                    <p className="news-status" role="alert">
                      Couldn&apos;t load the stories: {dayState.message}
                    </p>
                  ) : (
                    <>
                      {sections.length > 1 ? (
                        <nav className="news-jump" aria-label="Sections">
                          {sections.map((s) => (
                            <a key={s.id} href={`#${s.anchor}`}>
                              {s.title} <span>{bySection.get(s.id)?.length ?? 0}</span>
                            </a>
                          ))}
                        </nav>
                      ) : null}

                      {sections.map((s) => {
                        const stories = bySection.get(s.id) ?? [];
                        return (
                          <section key={s.id} id={s.anchor} className="news-section" aria-labelledby={`news-${s.anchor}-title`}>
                            <h2 id={`news-${s.anchor}-title`} className="news-section-title">
                              {s.title}
                            </h2>
                            {stories.length ? (
                              <div className="news-list">
                                {stories.map((item) => (
                                  <StoryCard key={item.id} item={item} />
                                ))}
                              </div>
                            ) : (
                              <p className="news-empty">{s.empty}</p>
                            )}
                            {s.id === "ai" && ready?.radar ? <RadarPanels radar={ready.radar} /> : null}
                          </section>
                        );
                      })}

                      {ready ? <LeftOut rejected={ready.rejected} /> : null}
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
