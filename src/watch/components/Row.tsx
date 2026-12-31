"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { factsOf, Poster } from "@watch/components/art";
import type { Title } from "@watch/lib/types";

/** A heading over a strip that scrolls sideways: by swipe, wheel, keyboard or the edge arrows. */
export function Row({ heading, note, className = "", children }: { heading: string; note?: string; className?: string; children: ReactNode }) {
  const strip = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const measure = () => {
      const start = el.scrollLeft < 8;
      const end = el.scrollLeft + el.clientWidth > el.scrollWidth - 8;
      setEnds((old) => (old.start === start && old.end === end ? old : { start, end }));
    };
    el.addEventListener("scroll", measure, { passive: true });
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    const items = new MutationObserver(measure);
    items.observe(el, { childList: true });
    return () => {
      el.removeEventListener("scroll", measure);
      sizes.disconnect();
      items.disconnect();
    };
  }, []);

  const move = (direction: 1 | -1) => strip.current?.scrollBy({ left: direction * strip.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <section className={`wt-row ${className}`}>
      <h2>{heading}</h2>
      {note ? <p className="wt-row-note">{note}</p> : null}
      <div className="wt-strip">
        {/* The titles inside take keyboard focus and scroll into view, so the arrows are for the mouse only. */}
        <button type="button" className="wt-arrow is-back" tabIndex={-1} aria-hidden="true" hidden={ends.start} onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
        <ul ref={strip}>{children}</ul>
        <button type="button" className="wt-arrow is-on" tabIndex={-1} aria-hidden="true" hidden={ends.end} onClick={() => move(1)}>
          <ChevronRight />
        </button>
      </div>
    </section>
  );
}

export type QuickAction = { label: string; Icon: LucideIcon; run: () => void };

/** A poster that opens the details. Hover or focus lifts it and shows why it is here. */
export function Tile({
  title,
  note,
  caption,
  rank,
  quick = [],
  onOpen,
}: {
  title: Title;
  note?: string;
  /** Always visible, under the poster. */
  caption?: string;
  rank?: number;
  quick?: QuickAction[];
  onOpen: (title: Title, note?: string) => void;
}) {
  const [leaving, setLeaving] = useState(false);
  return (
    <li className={`wt-tile ${rank ? "is-ranked" : ""} ${leaving ? "is-leaving" : ""}`}>
      {rank ? (
        <span className="wt-rank" aria-hidden="true">
          {rank}
        </span>
      ) : null}
      <div className="wt-tile-lift">
        <button type="button" className="wt-tile-open" aria-label={[title.title, note ?? caption].filter(Boolean).join(". ")} onClick={() => onOpen(title, note)}>
          <Poster title={title} />
          <span className="wt-tile-info" aria-hidden="true">
            <strong>{title.title}</strong>
            <span>{factsOf(title)}</span>
            {note ? <em>{note}</em> : null}
          </span>
        </button>
        {quick.length ? (
          <div className="wt-tile-quick">
            {quick.map(({ label, Icon, run }) => (
              <button
                key={label}
                type="button"
                className="wt-round"
                aria-label={`${label}: ${title.title}`}
                title={label}
                disabled={leaving}
                onClick={() => {
                  setLeaving(true);
                  setTimeout(run, 240);
                }}
              >
                <Icon aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {caption ? <p className="wt-tile-caption">{caption}</p> : null}
    </li>
  );
}

export function LoadingRows() {
  return (
    <div className="wt-loading" role="status" aria-label="Finding titles">
      {[0, 1].map((row) => (
        <div key={row} className="wt-loading-row" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} style={{ animationDelay: `${i * 90}ms` }} />
          ))}
        </div>
      ))}
    </div>
  );
}
