"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Info, Pause, Play, Plus, X } from "lucide-react";
import { Backdrop, factsOf, imageUrl } from "@watch/components/art";
import { titleKey, type Pick } from "@watch/lib/engine";
import type { Title } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

const SLIDE_MS = 9000;
const SWIPE_PX = 50;

/** A slideshow of films to choose from, by swipe, arrows or by itself. It waits while it is being touched or pointed at. */
export function Hero({ log, picks, paused, onOpen }: { log: WatchLog; picks: Pick[]; paused: boolean; onOpen: (title: Title, note?: string) => void }) {
  const [at, setAt] = useState(0);
  const [over, setOver] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [canTurn] = useState(() => matchMedia("(prefers-reduced-motion: no-preference)").matches);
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

  const step = (by: 1 | -1) => setAt((index + by + picks.length) % picks.length);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const pick = picks[index];
  if (!pick) return null;
  const { title, reason } = pick;

  return (
    <section
      className="wt-hero"
      aria-label="Films to choose from"
      onTouchStart={(e) => {
        touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }}
      onTouchEnd={(e) => {
        const from = touch.current;
        touch.current = null;
        if (!from || picks.length < 2) return;
        const dx = e.changedTouches[0].clientX - from.x;
        const dy = e.changedTouches[0].clientY - from.y;
        if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > 1.5 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
      }}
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
          <button type="button" className="wt-btn is-solid" onClick={() => onOpen(title, reason)}>
            <Info aria-hidden="true" />
            Details
          </button>
          <button type="button" className="wt-btn is-glass" aria-label={`Save ${title.title} for later`} onClick={() => log.answer(title, "want")}>
            <Plus aria-hidden="true" />
            Save
          </button>
          <button type="button" className="wt-round" aria-label={`${title.title} is not for me`} title="Not for me" onClick={() => log.answer(title, "skip")}>
            <X aria-hidden="true" />
          </button>
        </div>
      </div>
      {picks.length > 1 ? (
        <div className="wt-slides">
          <button type="button" className="wt-round is-bare" aria-label="Previous film" onClick={() => step(-1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <span>
            {index + 1} of {picks.length}
          </span>
          <button type="button" className="wt-round is-bare" aria-label="Next film" onClick={() => step(1)}>
            <ChevronRight aria-hidden="true" />
          </button>
          {canTurn ? (
            <button type="button" className="wt-round is-bare" aria-label={stopped ? "Play slides" : "Pause slides"} onClick={() => setStopped(!stopped)}>
              {stopped ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
