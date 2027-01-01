"use client";

import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from "react";
import { X } from "lucide-react";
import { SeasonSelect } from "@watch/components/Editor";
import { wasSkipped } from "@watch/lib/engine";
import type { Entry } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

function savedAs(entry: Entry | undefined): string {
  if (!entry) return "Removed";
  if (entry.picked_at) return "On your list. You’ll be asked how it was";
  if (entry.state === "want") return "Saved for later";
  if (entry.state === "skip") return "Won’t be suggested";
  if (wasSkipped(entry)) return "Skipped. Won’t be asked again";
  if (entry.state === "unseen") return "Marked as not seen";
  return { loved: "Loved it", liked: "Liked it", okay: "It was okay", disliked: "Didn’t like it" }[entry.rating ?? "liked"];
}

const TICK_MS = 200;
const EXIT_MS = 220;
const SWIPE_PX = 36;
const TAP_PX = 10;

/** What was just saved, with one-tap corrections. Optional: it leaves by itself, with a tap elsewhere, or with a swipe down. */
export function LastAnswerBar({ log }: { log: WatchLog }) {
  if (!log.last) return null;
  const { key } = log.last;
  const entry = log.entries.get(key);
  // A new answer for the same title starts a new bar.
  return <Bar key={`${key} ${entry?.state} ${entry?.rating}`} log={log} last={log.last} entry={entry} />;
}

function Bar({ log, last, entry }: { log: WatchLog; last: NonNullable<WatchLog["last"]>; entry: Entry | undefined }) {
  const name = (entry ?? last.before)?.meta.title;
  // A series just marked as seen can be set to an earlier season.
  const seasons = entry?.state === "seen" && !entry.picked_at && entry.viewings.length <= 1 && entry.media === "tv" && (entry.meta.seasons ?? 0) > 1;
  const [more, setMore] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const stay = seasons ? 5000 : 2500;

  const bar = useRef<HTMLElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const pressed = useRef(false);
  const drag = useRef<{ id: number; y: number; dy: number } | null>(null);

  const close = useEffectEvent(() => log.clearLast());
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => close(), EXIT_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  useEffect(() => {
    let left = stay;
    const timer = setInterval(() => {
      const el = bar.current;
      if (!el) return;
      // It waits while it is in use: a finger or mouse on it, keyboard focus in it, or its list open.
      const inUse = pressed.current || el.matches(":has(:focus-visible, select:focus)") || (matchMedia("(hover: hover)").matches && el.matches(":hover"));
      if (inUse) left = stay;
      else if (!document.hidden) left -= TICK_MS;
      fill.current?.style.setProperty("transform", `scaleX(${Math.max(0, left / stay)})`);
      if (left <= 0) setLeaving(true);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [more, stay]);

  // A tap anywhere else dismisses it, and still does what it was for. A scroll or a swipe does not count.
  // Not "click": iOS does not send that for taps on plain parts of the page.
  useEffect(() => {
    let tap: { id: number; x: number; y: number } | null = null;
    const down = (e: globalThis.PointerEvent) => {
      tap = bar.current?.contains(e.target as Node) ? null : { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const up = (e: globalThis.PointerEvent) => {
      pressed.current = false;
      if (e.type === "pointerup" && tap?.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < TAP_PX) setLeaving(true);
      tap = null;
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  function release(event: PointerEvent) {
    if (drag.current?.id !== event.pointerId) return;
    const { dy } = drag.current;
    drag.current = null;
    delete bar.current?.dataset.live;
    if (event.type === "pointerup" && dy > SWIPE_PX) setLeaving(true);
    else bar.current?.style.removeProperty("--dy");
  }

  return (
    <aside
      ref={bar}
      className={`wt-last ${seasons ? "has-seasons" : ""} ${more ? "is-more" : ""} ${leaving ? "is-leaving" : ""}`}
      aria-label="Last answer"
      onKeyDown={(e) => {
        if (e.key === "Escape") setLeaving(true);
      }}
      onPointerDown={(e) => {
        pressed.current = true;
        if (e.button !== 0 || (e.target as HTMLElement).closest("input, select, button")) return;
        drag.current = { id: e.pointerId, y: e.clientY, dy: 0 };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        drag.current.dy = Math.max(0, e.clientY - drag.current.y);
        e.currentTarget.dataset.live = "true";
        e.currentTarget.style.setProperty("--dy", `${drag.current.dy}px`);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <span className="wt-last-time" aria-hidden="true">
        <span ref={fill} />
      </span>
      <p role="status">
        <strong>{name}</strong> {savedAs(entry)}
      </p>
      {seasons ? <SeasonSelect entry={entry} log={log} /> : null}
      {seasons ? (
        <button type="button" className="wt-link wt-last-more" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? "Less" : "More"}
        </button>
      ) : null}
      <button type="button" className="wt-link" onClick={log.undo}>
        Undo
      </button>
      <button type="button" className="wt-round is-bare" aria-label="Close" onClick={() => setLeaving(true)}>
        <X aria-hidden="true" />
      </button>
    </aside>
  );
}
