"use client";

import { useEffect, useMemo, useState } from "react";
import { BellOff, Clock, Plus, X } from "lucide-react";
import { Backdrop, languageName, Poster, RatingButtons } from "@watch/components/art";
import { Hero } from "@watch/components/Hero";
import { LoadingRows, Row, Tile } from "@watch/components/Row";
import { addMonths, buildRows, dueRewatches, entryKey, isCrimeThriller, newSeasons, slideshow, titleKey, type Pick, type PickRow } from "@watch/lib/engine";
import { GENRE_NAMES } from "@watch/lib/genres";
import { isWanted } from "@watch/lib/unwanted";
import type { Entry, Title } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

const SLIDES = 12;
const REWATCHES = 15;
const FOLLOW_UPS = 3;
/** Long enough to have watched it. */
const ASK_AFTER_MS = 3 * 3_600_000;

const FILTERS = [
  { id: "all", label: "All" },
  { id: "crime", label: "Crime thrillers" },
  { id: "movie", label: "Films" },
  { id: "tv", label: "Series" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];
const passes = (title: Title, filter: Filter) => filter === "all" || (filter === "crime" ? isCrimeThriller(title) : title.media === filter);

type Shown = { day: string; titles: Title[] };

function readShown(key: string): Shown | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

const agoText = (years: number, about: boolean) => {
  const n = Math.floor(years);
  return `${about ? "about " : ""}${n} year${n === 1 ? "" : "s"} ago`;
};

export function Tonight({
  log,
  today,
  storageKey,
  dialogOpen,
  onOpen,
  onQuiz,
}: {
  log: WatchLog;
  today: string;
  storageKey: string | null;
  dialogOpen: boolean;
  onOpen: (title: Title, note?: string) => void;
  onQuiz: () => void;
}) {
  const { entries, pool, poolReady, poolError, fetching, fetchMore } = log;
  const all = useMemo(() => [...entries.values()], [entries]);
  const [filter, setFilter] = useState<Filter>("all");
  const [openedAt] = useState(() => Date.now());

  useEffect(() => {
    if (!poolReady && !fetching && !poolError) void fetchMore();
  }, [fetchMore, fetching, poolError, poolReady]);

  // The page is laid out once per visit, so nothing moves under the pointer.
  // Answered titles only drop out, and come back on Undo.
  const [layout, setLayout] = useState<PickRow[] | null>(null);
  if (poolReady && !layout) setLayout(buildRows(pool, all, GENRE_NAMES, languageName, today, log.seed));

  // Follow-ups: what was picked, then what was recommended on an earlier day.
  const [lastShown] = useState(() => (storageKey ? readShown(storageKey) : null));
  const picked = all.filter((e) => e.picked_at && openedAt - Date.parse(e.picked_at) > ASK_AFTER_MS);
  const offered = lastShown && lastShown.day < today ? lastShown.titles.filter((t) => isWanted(t) && !entries.has(titleKey(t))) : [];
  const followUps: { title: Title; entry: Entry | null }[] = [
    ...picked.map((entry) => ({ title: entry.meta, entry })),
    ...offered.map((title) => ({ title, entry: null })),
  ].slice(0, FOLLOW_UPS);
  const asking = new Set(followUps.map((f) => titleKey(f.title)));

  const isOpen = ({ title }: Pick) => {
    const key = titleKey(title);
    const state = entries.get(key)?.state;
    return (!state || state === "unseen") && !asking.has(key) && passes(title, filter);
  };
  const rows = (layout ?? []).map((row) => ({ ...row, picks: row.picks.filter(isOpen) })).filter((row) => row.picks.length > 0);
  const slides = slideshow(rows, SLIDES);
  // A film in the slideshow is not repeated in the rows below it.
  const sliding = new Set(slides.map((s) => titleKey(s.title)));
  const below = rows.map((row) => ({ ...row, picks: row.picks.filter((p) => !sliding.has(titleKey(p.title))) })).filter((row) => row.picks.length > 0);

  const rewatches = dueRewatches(all, today)
    .filter((r) => isWanted(r.entry.meta) && !r.entry.picked_at && passes(r.entry.meta, filter))
    .slice(0, REWATCHES);
  const seasons = newSeasons(all, today).filter((e) => !e.picked_at && passes(e.meta, filter));

  // Remember today's picks, so the next visit can ask about them.
  const remembered = filter === "all" ? JSON.stringify((rows[0]?.picks ?? []).slice(0, FOLLOW_UPS).map((p) => p.title)) : "[]";
  useEffect(() => {
    if (!storageKey || remembered === "[]") return;
    try {
      localStorage.setItem(storageKey, `{"day":"${today}","titles":${remembered}}`);
    } catch {
      // Storage full or blocked: the next visit just asks less.
    }
  }, [remembered, storageKey, today]);

  const seenCount = all.filter((e) => e.state === "seen").length;
  if (seenCount === 0) return <Welcome titles={[...pool.values()].map((i) => i.title)} onStart={onQuiz} />;

  return (
    <>
      {slides.length ? (
        <Hero key={filter} log={log} picks={slides} paused={dialogOpen} onOpen={onOpen} />
      ) : (
        <div className="wt-hero is-empty">{poolReady || poolError ? null : <span className="wt-hero-loading" />}</div>
      )}

      <div className="wt-rows">
        <div className="wt-filter">
          <div className="wt-chips" role="group" aria-label="Show">
            {FILTERS.map(({ id, label }) => (
              <button key={id} type="button" className="wt-chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                {label}
              </button>
            ))}
          </div>
          {seenCount < 20 ? (
            <button type="button" className="wt-chip is-nudge" onClick={onQuiz}>
              Rate a few more for better picks
            </button>
          ) : null}
        </div>

        {followUps.length ? (
          <Row heading="Did you watch these?" className="is-wide">
            {followUps.map(({ title, entry }) => (
              <li key={titleKey(title)} className="wt-wide">
                <Backdrop title={title} />
                <div className="wt-wide-body">
                  <p>{entry ? "You picked this last time" : "Recommended last time"}</p>
                  <h3>{title.title}</h3>
                  <RatingButtons name={title.title} onRate={(rating) => log.answer(title, rating, { on: today, about: true })} />
                  <button
                    type="button"
                    className="wt-link"
                    onClick={() => (entry ? log.change(entryKey(entry), { picked_at: null }) : log.answer(title, "unseen"))}
                  >
                    Not yet
                  </button>
                </div>
              </li>
            ))}
          </Row>
        ) : null}

        {seasons.length ? (
          <Row heading="New seasons" className="is-wide">
            {seasons.map((e) => (
              <li key={entryKey(e)} className="wt-wide">
                <Backdrop title={e.meta} />
                <div className="wt-wide-body">
                  <p>
                    Season {e.meta.seasons} is out. You’ve seen up to season {e.seasons_seen}.
                  </p>
                  <h3>{e.meta.title}</h3>
                  <div className="wt-actions">
                    <button
                      type="button"
                      className="wt-btn is-solid"
                      onClick={() =>
                        log.change(entryKey(e), {
                          seasons_seen: e.meta.seasons ?? e.seasons_seen,
                          viewings: [...e.viewings, { on: today, about: true }],
                        })
                      }
                    >
                      I’m caught up
                    </button>
                    <button type="button" className="wt-btn is-glass" onClick={() => log.change(entryKey(e), { snoozed_until: addMonths(today, 2) })}>
                      Not now
                    </button>
                    <button type="button" className="wt-link" onClick={() => log.change(entryKey(e), { muted: true })}>
                      Stopped watching
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </Row>
        ) : null}

        {!poolReady && !poolError ? <LoadingRows /> : null}

        {(below.length || !rewatches.length ? below : [null]).map((row, i) => (
          <PickRowView key={row?.id ?? "rewatch"} row={row} log={log} onOpen={onOpen}>
            {/* Rewatches sit high on the page, right after the top picks. */}
            {i === 0 && rewatches.length ? (
              <Row heading="Worth another watch" note="Favourites you haven’t seen in years">
                {rewatches.map(({ entry, years }) => {
                  const last = entry.viewings.at(-1);
                  const note = `${entry.rating === "loved" ? "Loved it" : "Liked it"}, ${agoText(years, last?.about ?? true)}`;
                  return (
                    <Tile
                      key={entryKey(entry)}
                      title={entry.meta}
                      caption={note}
                      onOpen={() => onOpen(entry.meta, note)}
                      quick={[
                        { label: "Ask me in 6 months", Icon: Clock, run: () => log.change(entryKey(entry), { snoozed_until: addMonths(today, 6) }) },
                        { label: "Never suggest again", Icon: BellOff, run: () => log.change(entryKey(entry), { muted: true }) },
                      ]}
                    />
                  );
                })}
              </Row>
            ) : null}
          </PickRowView>
        ))}

        {poolReady && rows.length === 0 ? (
          <section className="wt-empty">
            <h2>Nothing new to suggest here</h2>
            <p>Answer a few more titles and this fills up again.</p>
            <button type="button" className="wt-btn is-solid" onClick={onQuiz}>
              Keep going
            </button>
          </section>
        ) : null}
      </div>
    </>
  );
}

function PickRowView({ row, log, onOpen, children }: { row: PickRow | null; log: WatchLog; onOpen: (title: Title, note?: string) => void; children?: React.ReactNode }) {
  if (!row) return children;
  const ranked = row.id === "top";
  return (
    <>
      <Row heading={row.heading} className={ranked ? "is-ranked" : ""}>
        {row.picks.map(({ title, reason }, i) => (
          <Tile
            key={titleKey(title)}
            title={title}
            note={reason}
            rank={ranked ? i + 1 : undefined}
            onOpen={onOpen}
            quick={[
              { label: "Save for later", Icon: Plus, run: () => log.answer(title, "want") },
              { label: "Not for me", Icon: X, run: () => log.answer(title, "skip") },
            ]}
          />
        ))}
      </Row>
      {children}
    </>
  );
}

/** First visit: a drifting wall of posters behind one button. */
function Welcome({ titles, onStart }: { titles: Title[]; onStart: () => void }) {
  const wall = titles.filter((t) => t.poster).slice(0, 36);
  return (
    <section className="wt-welcome">
      <div className="wt-wall" aria-hidden="true">
        {[0, 1, 2].map((line) => {
          const posters = wall.filter((_, i) => i % 3 === line);
          return (
            <div key={line} className="wt-wall-line">
              {[...posters, ...posters].map((t, i) => (
                <Poster key={i} title={t} />
              ))}
            </div>
          );
        })}
      </div>
      <div className="wt-welcome-text">
        <h1>What have you seen?</h1>
        <p>Swipe through some titles. Each answer picks the next one, and your recommendations build themselves.</p>
        <button type="button" className="wt-btn is-solid is-big" onClick={onStart}>
          Start
        </button>
      </div>
    </section>
  );
}
