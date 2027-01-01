"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Bookmark, EyeOff, Heart, Meh, ThumbsDown, ThumbsUp, type LucideIcon } from "lucide-react";
import { factsOf, Poster, Wash } from "@watch/components/art";
import { Score } from "@watch/components/FilmRow";
import { Reasons } from "@watch/components/Reasons";
import { nextQuestions, titleKey } from "@watch/lib/engine";
import type { Title, TitleDetails } from "@watch/lib/types";
import type { Answer, WatchLog } from "@watch/lib/useWatchLog";

const LOW = 12;
const SWIPE_PX = 90;
const TAP_PX = 6;
const EXIT_MS = 420;
const WARM_UP = 20;

/** Best to worst, in one bar. */
const SCALE: { value: Answer; label: string; Icon: LucideIcon }[] = [
  { value: "loved", label: "Loved", Icon: Heart },
  { value: "liked", label: "Liked", Icon: ThumbsUp },
  { value: "okay", label: "Okay", Icon: Meh },
  { value: "disliked", label: "Disliked", Icon: ThumbsDown },
];
/** What the card says as it leaves. */
const STAMPS: Record<Answer, string> = { loved: "Loved", liked: "Liked", okay: "Okay", disliked: "Disliked", unseen: "Not seen", want: "Saved", skip: "Not for me" };
/** The number keys, in this order; the one after them skips. */
const KEYS: Answer[] = ["loved", "liked", "okay", "disliked", "unseen", "want", "skip"];
const SKIP_KEY = String(KEYS.length + 1);

type Leaving = { id: number; title: Title; value: Answer; from: number };

/** "Have you seen this?" as a deck of cards. Swipe right for liked, left for not seen, or use the buttons. */
export function Deck({ log, paused, onOpen }: { log: WatchLog; paused: boolean; onOpen: (title: Title) => void }) {
  const { entries, pool: all, passed, fetching, poolError, canFetch, fetchMore } = log;
  const pool = useMemo(() => (passed.size ? new Map([...all].filter(([key]) => !passed.has(key))) : all), [all, passed]);
  const questions = useMemo(() => nextQuestions(pool, [...entries.values()], LOW), [entries, pool]);

  // Keep the open card while new titles arrive, so a tap never lands on another film.
  const [heldKey, setHeldKey] = useState<string | null>(null);
  const [heldReason, setHeldReason] = useState("");
  // The last answer. When Undo takes it back, that card returns to the top.
  const [answered, setAnswered] = useState<{ key: string; reason: string } | null>(() => (log.last ? { key: log.last.key, reason: "" } : null));
  // Answers given in the details count too.
  const lastKey = log.last?.key;
  if (lastKey && answered?.key !== lastKey && entries.has(lastKey)) setAnswered({ key: lastKey, reason: "" });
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

  // The next card's details are fetched early, so its cast and services are there when it comes up.
  const next = behind[0]?.title;
  const loadDetails = log.details;
  useEffect(() => {
    if (next) loadDetails(next).catch(() => {});
  }, [loadDetails, next]);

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
    // Far enough that letting go gives the answer.
    el.dataset.sure = String(Math.abs(dx) > SWIPE_PX);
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

  /** No answer: the next card, and this one another day. */
  function skip() {
    if (!title) return;
    setDrag(0, false);
    log.pass(titleKey(title));
  }

  function release(event: PointerEvent) {
    if (drag.current?.id !== event.pointerId) return;
    const { dx } = drag.current;
    drag.current = null;
    if (event.type === "pointerup" && Math.abs(dx) > SWIPE_PX) give(dx > 0 ? "liked" : "unseen", dx);
    else {
      setDrag(0, false);
      if (event.type === "pointerup" && title && Math.abs(dx) < TAP_PX) onOpen(title);
    }
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (paused || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as HTMLElement).closest("input, select, textarea")) return;
    if (event.key === SKIP_KEY || event.key === "ArrowDown") {
      event.preventDefault();
      skip();
      return;
    }
    const value = event.key === "ArrowRight" ? "liked" : event.key === "ArrowLeft" ? "unseen" : KEYS[Number(event.key) - 1];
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
  const keyOf = (value: Answer) => <kbd aria-hidden="true">{KEYS.indexOf(value) + 1}</kbd>;

  return (
    <section className="wt-deck" aria-labelledby="wt-deck-title">
      <Wash key={titleKey(title)} title={title} className="wt-deck-art" />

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
            {STAMPS.liked}
          </span>
          <span className="wt-stamp is-left" aria-hidden="true">
            {STAMPS.unseen}
          </span>
          {/* On the card, but not a place to drag it from. */}
          <button type="button" className="wt-save" aria-label="Save: want to watch" title="Want to watch" onPointerDown={(e) => e.stopPropagation()} onClick={() => give("want")}>
            <Bookmark aria-hidden="true" />
            <span>Save</span>
          </button>
        </div>
        {leaving.map((l) => (
          <div key={l.id} className={`wt-card is-leaving to-${l.value}`} style={{ "--from": `${l.from}px` } as CSSProperties} aria-hidden="true">
            <Poster title={l.title} large />
            <span className="wt-stamp is-shown">{STAMPS[l.value]}</span>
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
          <div className="wt-deck-score">
            <Score title={title} />
            <button type="button" className="wt-link" onClick={() => onOpen(title)}>
              Details
            </button>
          </div>
        </div>
        <About key={`about ${titleKey(title)}`} title={title} log={log} />
        <div className="wt-deck-answers">
          <h2>Seen it? How was it?</h2>
          <div className="wt-answer-rows">
            <div className="wt-scale" role="group" aria-label="Seen it? How was it?">
              {SCALE.map(({ value, label, Icon }) => (
                <button key={value} type="button" className={`wt-answer is-${value}`} onClick={() => give(value)}>
                  <Icon aria-hidden="true" />
                  <span>{label}</span>
                  {keyOf(value)}
                </button>
              ))}
            </div>
            <button type="button" className="wt-answer is-unseen" onClick={() => give("unseen")}>
              <EyeOff aria-hidden="true" />
              <span>Haven’t seen it</span>
              {keyOf("unseen")}
            </button>
            <div className="wt-quiet">
              <button type="button" className="wt-link is-pass" onClick={skip}>
                Skip
              </button>
              <button type="button" className="wt-link is-skip" onClick={() => give("skip")}>
                Not for me
              </button>
            </div>
          </div>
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
      </div>
    </section>
  );
}

/** What it is about, who made it, where it streams, and reasons for and against it. */
function About({ title, log }: { title: Title; log: WatchLog }) {
  const loadDetails = log.details;
  const [details, setDetails] = useState<TitleDetails | "failed" | null>(null);
  useEffect(() => {
    let gone = false;
    loadDetails(title).then(
      (d) => !gone && setDetails(d),
      () => !gone && setDetails("failed"),
    );
    return () => {
      gone = true;
    };
  }, [loadDetails, title]);

  const known = details === "failed" ? null : details;
  const people = [known?.director ? `By ${known.director}` : "", known?.cast.length ? `With ${known.cast.slice(0, 3).join(", ")}` : ""].filter(Boolean).join(". ");
  const services = known?.services?.map((s) => s.name).slice(0, 3);
  // The lines keep their place while they load, so nothing below them moves.
  return (
    <div className="wt-deck-about">
      <p className="wt-deck-overview">{title.overview || "TMDB has no description of this one."}</p>
      <p className="wt-deck-people">{people || "\u00a0"}</p>
      <p className={`wt-deck-stream ${services?.length ? "is-on" : ""}`}>
        {!details ? "Checking where it streams…" : !services ? "\u00a0" : services.length ? `Streaming on ${services.join(", ")}` : "Not streaming in India now"}
      </p>
      <Reasons title={title} log={log} />
    </div>
  );
}
