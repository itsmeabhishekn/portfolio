"use client";

import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from "react";
import { X } from "lucide-react";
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
const STAY_MS = 5000;
const SWIPE_PX = 36;
const TAP_PX = 10;

/**
 * Answers save without a message on the screen; screen readers still hear them. Only a title removed
 * from the history shows a bar, because that cannot be undone anywhere else.
 */
export function LastAnswerBar({ log }: { log: WatchLog }) {
  const { last } = log;
  const entry = last ? log.entries.get(last.key) : undefined;
  return (
    <>
      <p className="wt-sr" role="status">
        {last && (entry ?? last.before) ? `${(entry ?? last.before)!.meta.title}: ${savedAs(entry)}` : ""}
      </p>
      {last?.before && !entry ? <RemovedBar key={last.key} log={log} name={last.before.meta.title} /> : null}
    </>
  );
}

/** It leaves by itself, with a tap elsewhere, or with a swipe down. */
function RemovedBar({ log, name }: { log: WatchLog; name: string }) {
  const [leaving, setLeaving] = useState(false);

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
    let left = STAY_MS;
    const timer = setInterval(() => {
      const el = bar.current;
      if (!el) return;
      // It waits while it is in use: a finger or mouse on it, keyboard focus in it.
      const inUse = pressed.current || el.matches(":has(:focus-visible)") || (matchMedia("(hover: hover)").matches && el.matches(":hover"));
      if (inUse) left = STAY_MS;
      else if (!document.hidden) left -= TICK_MS;
      fill.current?.style.setProperty("transform", `scaleX(${Math.max(0, left / STAY_MS)})`);
      if (left <= 0) setLeaving(true);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);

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
      className={`wt-last ${leaving ? "is-leaving" : ""}`}
      aria-label="Removed"
      onKeyDown={(e) => {
        if (e.key === "Escape") setLeaving(true);
      }}
      onPointerDown={(e) => {
        pressed.current = true;
        if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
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
      <p>
        <strong>{name}</strong> Removed
      </p>
      <button type="button" className="wt-link" onClick={log.undo}>
        Undo
      </button>
      <button type="button" className="wt-round is-bare" aria-label="Close" onClick={() => setLeaving(true)}>
        <X aria-hidden="true" />
      </button>
    </aside>
  );
}
