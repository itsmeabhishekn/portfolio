"use client";

import { useEffect, useState } from "react";
import { Info, Pause, Play, Plus, X } from "lucide-react";
import { Backdrop, factsOf, imageUrl } from "@watch/components/art";
import { titleKey, type Pick } from "@watch/lib/engine";
import type { Title } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

const SLIDE_MS = 9000;

/** The best few picks, full width. Turns by itself only with a mouse, never under a finger or the pointer. */
export function Hero({ log, picks, paused, onOpen }: { log: WatchLog; picks: Pick[]; paused: boolean; onOpen: (title: Title, note?: string) => void }) {
  const [at, setAt] = useState(0);
  const [over, setOver] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [canTurn] = useState(() => matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches);
  const index = Math.min(at, picks.length - 1);
  const turning = canTurn && !stopped && !over && !paused && picks.length > 1;

  useEffect(() => {
    if (!turning) return;
    const timer = setTimeout(() => setAt((index + 1) % picks.length), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, picks.length, turning]);

  // The next slide's artwork is fetched early, so the change is a fade and not a wait.
  const next = picks[(index + 1) % picks.length]?.title.backdrop;
  useEffect(() => {
    if (turning && next) new Image().src = imageUrl(next, "w1280");
  }, [next, turning]);

  const pick = picks[index];
  if (!pick) return null;
  const { title, reason } = pick;

  return (
    <section
      className="wt-hero"
      aria-label="Tonight’s best picks"
      onPointerEnter={() => setOver(true)}
      onPointerLeave={() => setOver(false)}
      onFocus={() => setOver(true)}
      onBlur={() => setOver(false)}
    >
      <Backdrop key={titleKey(title)} title={title} className="wt-hero-art" />
      <div key={`text-${titleKey(title)}`} className="wt-hero-text">
        <p className="wt-hero-reason">{reason}</p>
        <h1>{title.title}</h1>
        <p className="wt-facts">{factsOf(title)}</p>
        {title.overview ? <p className="wt-hero-overview">{title.overview}</p> : null}
        <div className="wt-actions">
          <button type="button" className="wt-btn is-solid" onClick={() => log.pickTonight(title)}>
            <Play aria-hidden="true" fill="currentColor" />
            Watching tonight
          </button>
          <button type="button" className="wt-btn is-glass" onClick={() => onOpen(title, reason)}>
            <Info aria-hidden="true" />
            Details
          </button>
          <button type="button" className="wt-round" aria-label={`Save ${title.title} for later`} title="Save for later" onClick={() => log.answer(title, "want")}>
            <Plus aria-hidden="true" />
          </button>
          <button type="button" className="wt-round is-extra" aria-label={`${title.title} is not for me`} title="Not for me" onClick={() => log.answer(title, "skip")}>
            <X aria-hidden="true" />
          </button>
        </div>
      </div>
      {picks.length > 1 ? (
        <div className="wt-dots">
          {canTurn ? (
            <button type="button" className="wt-dots-pause" aria-label={stopped ? "Play slides" : "Pause slides"} onClick={() => setStopped(!stopped)}>
              {stopped ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            </button>
          ) : null}
          {picks.map((p, i) => (
            <button
              key={titleKey(p.title)}
              type="button"
              className="wt-dot"
              aria-label={`Show ${p.title.title}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => setAt(i)}
            >
              <span className={i === index && turning ? "is-running" : ""} style={{ animationDuration: `${SLIDE_MS}ms` }} />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
