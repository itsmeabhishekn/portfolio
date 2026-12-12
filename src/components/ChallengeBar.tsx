"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { challengeStatus, type Challenge } from "@/lib/challenge";
import "./challenge-bar.css";

/** Local calendar day, so the count turns over at local midnight. */
function localDay(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const date = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${date}`;
}

/** Re-reads the day every minute, so an open tab rolls over at midnight. */
function subscribeToDay(onChange: () => void): () => void {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * Countdown line at the bottom of the app header: the goal, one segment per
 * day, and how many days are left.
 */
export function ChallengeBar({ challenge }: { challenge: Challenge }) {
  // The site is a static export: the date is only known in the browser.
  const today = useSyncExternalStore(subscribeToDay, localDay, () => null);
  const status = today ? challengeStatus(challenge, today) : null;

  const day = status?.phase === "active" ? status.day : status?.phase === "over" ? challenge.days + 1 : 0;
  const headline =
    status === null
      ? ""
      : status.phase === "active"
        ? status.left === 1
          ? "last day"
          : `${status.left} days left`
        : status.phase === "upcoming"
          ? `Starts in ${plural(status.startsIn, "day")}`
          : "Challenge complete";

  return (
    <section className="challenge-bar" aria-label={challenge.label} aria-busy={status === null}>
      <p className="challenge-goal">{challenge.goal}</p>

      <div
        className="challenge-track"
        style={{ "--cb-days": challenge.days } as CSSProperties}
        role="progressbar"
        aria-label="Challenge progress"
        aria-valuemin={0}
        aria-valuemax={challenge.days}
        aria-valuenow={status?.phase === "active" ? status.done : status?.phase === "over" ? challenge.days : 0}
        aria-valuetext={status?.phase === "active" ? `Day ${status.day} of ${challenge.days}` : headline}
      >
        {Array.from({ length: challenge.days }, (_, index) => {
          const n = index + 1;
          const state = n < day ? "done" : n === day ? "today" : "ahead";
          return <span key={n} className={`challenge-seg is-${state}`} />;
        })}
      </div>

      <p className="challenge-left">
        {status?.phase === "active" ? `Day ${status.day} of ${challenge.days}, ` : null}
        {headline || "\u00a0"}
      </p>
    </section>
  );
}
