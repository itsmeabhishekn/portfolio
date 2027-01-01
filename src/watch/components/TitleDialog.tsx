"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Bookmark, Clapperboard, Clock, Play, Star, X } from "lucide-react";
import { Backdrop, factsOf, RatingButtons } from "@watch/components/art";
import { EntryEditor } from "@watch/components/Editor";
import { Reasons } from "@watch/components/Reasons";
import { Tile } from "@watch/components/Row";
import { addMonths, titleKey } from "@watch/lib/engine";
import { tintOf } from "@watch/lib/tint";
import { isWanted } from "@watch/lib/unwanted";
import type { Title, TitleDetails } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

export type Opened = { title: Title; note?: string };

/** Everything about one title, over the page. */
export function TitleDialog({
  opened,
  log,
  today,
  onOpen,
  onClose,
}: {
  opened: Opened;
  log: WatchLog;
  today: string;
  onOpen: (title: Title, note?: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);
  const { poster } = opened.title;
  const [tint, setTint] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    void (poster ? tintOf(poster) : Promise.resolve(null)).then((colour) => !gone && setTint(colour));
    return () => {
      gone = true;
    };
  }, [poster]);
  // Closing through the element gives focus back to the poster it came from.
  const close = () => dialog.current?.close();
  return (
    <dialog
      ref={dialog}
      className="wt-dialog"
      style={tint ? ({ "--wt-raised": tint } as CSSProperties) : undefined}
      aria-label={opened.title.title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <Content key={titleKey(opened.title)} {...opened} log={log} today={today} onOpen={onOpen} close={close} />
    </dialog>
  );
}

function Content({ title, note, log, today, onOpen, close }: Opened & { log: WatchLog; today: string; onOpen: (title: Title, note?: string) => void; close: () => void }) {
  const loadDetails = log.details;
  const [details, setDetails] = useState<TitleDetails | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    top.current?.closest("dialog")?.scrollTo(0, 0);
    loadDetails(title).then(
      (d) => !gone && setDetails(d),
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [loadDetails, title]);

  const entry = log.entries.get(titleKey(title));
  const full = details?.title ?? title;
  const more = (details?.related ?? [])
    .map((r) => r.title)
    .filter((t) => {
      const state = log.entries.get(titleKey(t))?.state;
      return t.poster && isWanted(t) && state !== "seen" && state !== "skip";
    })
    .slice(0, 12);
  const extent =
    full.media === "tv" ? (full.seasons ? `${full.seasons} season${full.seasons === 1 ? "" : "s"}` : "") : full.runtime ? `${Math.floor(full.runtime / 60)}h ${full.runtime % 60}m` : "";
  const act = (run: () => void) => () => {
    run();
    close();
  };

  return (
    <div ref={top} className="wt-sheet">
      <div className="wt-close">
        <button type="button" className="wt-round" aria-label="Close" onClick={close}>
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="wt-sheet-art">
        {playing && details?.trailer ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${details.trailer}?autoplay=1&rel=0`}
            title={`Trailer for ${title.title}`}
            allow="autoplay; encrypted-media; fullscreen"
            allowFullScreen
          />
        ) : (
          <>
            <Backdrop title={full} />
            <div className="wt-sheet-title">
              {note ? <p className="wt-hero-reason">{note}</p> : null}
              <h2>{title.title}</h2>
            </div>
          </>
        )}
      </div>

      <div className="wt-sheet-body">
        {entry?.state === "seen" ? (
          <RatingButtons name={title.title} value={entry.rating} onRate={(rating) => log.answer(title, rating)} />
        ) : null}
        <div className="wt-actions">
          <button type="button" className="wt-btn is-solid" disabled={Boolean(entry?.picked_at)} onClick={act(() => log.pick(title))}>
            <Play aria-hidden="true" fill="currentColor" />
            {entry?.picked_at ? "You picked this" : "I’ll watch this"}
          </button>
          {details?.trailer && !playing ? (
            <button type="button" className="wt-btn is-glass" onClick={() => setPlaying(true)}>
              <Clapperboard aria-hidden="true" />
              Trailer
            </button>
          ) : null}
          {/* A seen title only has a note when it was offered as a rewatch. */}
          {entry?.state === "seen" ? (
            note ? (
              <button type="button" className="wt-btn is-glass" onClick={act(() => log.change(titleKey(title), { snoozed_until: addMonths(today, 6) }))}>
                <Clock aria-hidden="true" />
                Ask me in 6 months
              </button>
            ) : null
          ) : (
            <>
              <button type="button" className="wt-btn is-glass" onClick={act(() => log.answer(title, entry?.state === "want" ? "unseen" : "want"))}>
                <Bookmark aria-hidden="true" fill={entry?.state === "want" ? "currentColor" : "none"} />
                {entry?.state === "want" ? "Remove from saved" : "Save for later"}
              </button>
              <button type="button" className="wt-btn is-glass" onClick={act(() => log.answer(title, "skip"))}>
                <X aria-hidden="true" />
                Not for me
              </button>
            </>
          )}
        </div>

        <div className="wt-sheet-columns">
          <div>
            <p className="wt-facts">
              {[factsOf(full), extent].filter(Boolean).join(" · ")}
              {full.votes >= 20 ? (
                <span className="wt-score">
                  <Star aria-hidden="true" fill="currentColor" /> {full.score.toFixed(1)} on TMDB
                </span>
              ) : null}
            </p>
            {full.overview ? <p className="wt-sheet-overview">{full.overview}</p> : null}
            {entry?.state === "seen" ? null : <Reasons title={full} log={log} />}
          </div>
          <dl>
            {details?.director ? (
              <div>
                <dt>{title.media === "tv" ? "Created by" : "Director"}</dt>
                <dd>{details.director}</dd>
              </div>
            ) : null}
            {details?.services ? (
              <div>
                <dt>Where to watch in India</dt>
                <dd>{details.services.map((s) => s.name).join(", ") || "Not on a streaming service"}</dd>
              </div>
            ) : null}
            {details?.cast.length ? (
              <div>
                <dt>Cast</dt>
                <dd>{details.cast.join(", ")}</dd>
              </div>
            ) : null}
          </dl>
        </div>
        {failed ? <p className="wt-facts">Trailer and cast could not be loaded.</p> : null}

        {entry?.state === "seen" ? (
          <EntryEditor entry={entry} log={log} today={today} onRemoved={close} />
        ) : (
          <div className="wt-sheet-seen">
            <h3>Already seen it?</h3>
            <RatingButtons name={title.title} onRate={(rating) => act(() => log.answer(title, rating))()} />
          </div>
        )}

        {more.length ? (
          <div className="wt-more">
            <h3>More like this</h3>
            <ul className="wt-posters is-small">
              {more.map((t) => (
                <Tile key={titleKey(t)} title={t} onOpen={() => onOpen(t)} />
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
