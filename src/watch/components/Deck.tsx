"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Bookmark, EyeOff, Heart, ThumbsDown, ThumbsUp, X, type LucideIcon } from "lucide-react";
import { Backdrop, factsOf, Poster } from "@watch/components/art";
import { nextQuestions, titleKey } from "@watch/lib/engine";
import type { Title } from "@watch/lib/types";
import type { Answer, WatchLog } from "@watch/lib/useWatchLog";

const LOW = 12;
const SWIPE_PX = 90;
const EXIT_MS = 420;
const WARM_UP = 20;

const ANSWERS: { value: Answer; label: string; Icon: LucideIcon; seen: boolean }[] = [
  { value: "loved", label: "Loved it", Icon: Heart, seen: true },
  { value: "liked", label: "Liked it", Icon: ThumbsUp, seen: true },
  { value: "disliked", label: "Didn’t like it", Icon: ThumbsDown, seen: true },
  { value: "unseen", label: "Not seen", Icon: EyeOff, seen: false },
  { value: "want", label: "Want to watch", Icon: Bookmark, seen: false },
  { value: "skip", label: "Not for me", Icon: X, seen: false },
];
const labelOf = (value: Answer) => ANSWERS.find((a) => a.value === value)!.label;

type Leaving = { id: number; title: Title; value: Answer; from: number };

/** "Have you seen this?" as a deck of cards. Swipe right for liked, left for not seen, or use the buttons. */
export function Deck({ log, paused }: { log: WatchLog; paused: boolean }) {
  const { entries, pool, fetching, poolError, canFetch, fetchMore } = log;
  const questions = useMemo(() => nextQuestions(pool, [...entries.values()], LOW), [entries, pool]);

  // Keep the open card while new titles arrive, so a tap never lands on another film.
  const [heldKey, setHeldKey] = useState<string | null>(null);
  const [heldReason, setHeldReason] = useState("");
  // The last answer. When Undo takes it back, that card returns to the top.
  const [answered, setAnswered] = useState<{ key: string; reason: string } | null>(() => (log.last ? { key: log.last.key, reason: "" } : null));
  if (answered && !entries.has(answered.key) && pool.has(answered.key)) {
    setHeldKey(answered.key);
    setHeldReason(answered.reason || (questions.find((q) => titleKey(q.title) === answered.key)?.reason ?? ""));
    setAnswered(null);
  }
  const held = heldKey && !entries.has(heldKey) ? pool.get(heldKey) : undefined;
  const title = held?.title ?? questions[0]?.title;
  if (!held && title) {
    setHeldKey(titleKey(title));
    setHeldReason(questions[0].reason);
  }
  const behind = questions.filter((q) => !title || titleKey(q.title) !== titleKey(title)).slice(0, 2);

  const low = questions.length < LOW;
  useEffect(() => {
    if (low && canFetch && !fetching && !poolError) void fetchMore();
  }, [canFetch, fetchMore, fetching, low, poolError]);

  const card = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; dx: number } | null>(null);
  const [leaving, setLeaving] = useState<Leaving[]>([]);
  const count = useRef(0);

  function setDrag(dx: number, live: boolean) {
    const el = card.current;
    if (!el) return;
    el.style.setProperty("--dx", String(dx));
    el.dataset.live = String(live);
    el.dataset.side = dx > 24 ? "right" : dx < -24 ? "left" : "";
  }

  function give(value: Answer, from = 0) {
    if (!title) return;
    const id = ++count.current;
    setDrag(0, false);
    setLeaving((all) => [...all, { id, title, value, from }]);
    setTimeout(() => setLeaving((all) => all.filter((l) => l.id !== id)), EXIT_MS);
    setAnswered({ key: titleKey(title), reason: heldReason });
    log.answer(title, value);
  }

  function release(event: PointerEvent) {
    if (drag.current?.id !== event.pointerId) return;
    const { dx } = drag.current;
    drag.current = null;
    if (event.type === "pointerup" && Math.abs(dx) > SWIPE_PX) give(dx > 0 ? "liked" : "unseen", dx);
    else setDrag(0, false);
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (paused || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as HTMLElement).closest("input, select, textarea")) return;
    const value = event.key === "ArrowRight" ? "liked" : event.key === "ArrowLeft" ? "unseen" : ANSWERS[Number(event.key) - 1]?.value;
    if (!value) return;
    event.preventDefault();
    give(value);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  if (!title) {
    return (
      <section className="wt-empty is-page">
        <h1>{fetching ? "Finding titles to ask about…" : "No more questions for now"}</h1>
        {!fetching && !poolError ? <p>Search in History to add anything that was missed.</p> : null}
      </section>
    );
  }

  const seen = [...entries.values()].filter((e) => e.state === "seen").length;
  const button = ({ value, label, Icon }: (typeof ANSWERS)[number], i: number) => (
    <button key={value} type="button" className={`wt-answer is-${value}`} onClick={() => give(value)}>
      <Icon aria-hidden="true" />
      <span>{label}</span>
      <kbd aria-hidden="true">{i + 1}</kbd>
    </button>
  );

  return (
    <section className="wt-deck" aria-labelledby="wt-deck-title">
      <Backdrop key={titleKey(title)} title={title} className="wt-deck-art" />

      <div className="wt-cards">
        {behind.toReversed().map(({ title: next }, i) => (
          <div key={titleKey(next)} className={`wt-card is-behind-${behind.length - i}`} aria-hidden="true">
            <Poster title={next} large />
          </div>
        ))}
        <div
          key={titleKey(title)}
          ref={card}
          className="wt-card is-top"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            drag.current = { id: e.pointerId, x: e.clientX, dx: 0 };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current?.id !== e.pointerId) return;
            drag.current.dx = e.clientX - drag.current.x;
            setDrag(drag.current.dx, true);
          }}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <Poster title={title} large />
          <span className="wt-stamp is-right" aria-hidden="true">
            Liked it
          </span>
          <span className="wt-stamp is-left" aria-hidden="true">
            Not seen
          </span>
        </div>
        {leaving.map((l) => (
          <div key={l.id} className={`wt-card is-leaving to-${l.value}`} style={{ "--from": `${l.from}px` } as CSSProperties} aria-hidden="true">
            <Poster title={l.title} large />
            <span className="wt-stamp is-shown">{labelOf(l.value)}</span>
          </div>
        ))}
      </div>

      <div className="wt-deck-body">
        <div key={titleKey(title)} className="wt-deck-text">
          <p className="wt-hero-reason">{heldReason}</p>
          <h1 id="wt-deck-title" aria-live="polite">
            {title.title}
          </h1>
          <p className="wt-facts">{factsOf(title)}</p>
          {title.overview ? <p className="wt-deck-overview">{title.overview}</p> : null}
        </div>
        <h2>Seen it?</h2>
        <div className="wt-answers">{ANSWERS.slice(0, 3).map(button)}</div>
        <div className="wt-answers">{ANSWERS.slice(3).map((a, i) => button(a, i + 3))}</div>
        {seen < WARM_UP ? (
          <div className="wt-warmup">
            <span>Learning your taste</span>
            <span>
              {seen} of {WARM_UP} seen
            </span>
            <div role="progressbar" aria-label="Learning your taste" aria-valuemin={0} aria-valuemax={WARM_UP} aria-valuenow={seen}>
              <span style={{ transform: `scaleX(${seen / WARM_UP})` }} />
            </div>
          </div>
        ) : (
          <p className="wt-facts">{seen} titles in your history</p>
        )}
      </div>
    </section>
  );
}
