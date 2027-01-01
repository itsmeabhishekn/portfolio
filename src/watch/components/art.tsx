"use client";

import { useState, type CSSProperties } from "react";
import { Heart, Meh, ThumbsDown, ThumbsUp } from "lucide-react";
import { GENRE_NAMES } from "@watch/lib/genres";
import type { Rating, Title } from "@watch/lib/types";

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });

export function languageName(code: string): string {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/** "2013 · Malayalam · Crime, Drama" */
export function factsOf(title: Title): string {
  const genres = title.genres.flatMap((g) => GENRE_NAMES[g] ?? []).slice(0, 2).join(", ");
  return [title.released.slice(0, 4), title.media === "tv" ? "Series" : "", title.lang ? languageName(title.lang) : "", genres]
    .filter(Boolean)
    .join(" · ");
}

export const imageUrl = (path: string, size: "w92" | "w300" | "w342" | "w500" | "w780" | "w1280") => `https://image.tmdb.org/t/p/${size}${path}`;

/** A title without a poster gets its name on a colour of its own. */
export function Poster({ title, large = false }: { title: Title; large?: boolean }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  if (!title.poster || state === "failed") {
    return (
      <span className="wt-poster is-blank" style={{ "--hue": (title.id * 47) % 360 } as CSSProperties} aria-hidden="true">
        {title.title}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static export: next/image cannot resize
    <img
      className={`wt-poster ${state === "ready" ? "is-ready" : ""}`}
      src={imageUrl(title.poster, large ? "w500" : "w342")}
      alt=""
      draggable={false}
      decoding="async"
      loading={large ? "eager" : "lazy"}
      onLoad={() => setState("ready")}
      onError={() => setState("failed")}
      // A cached image can finish before React listens.
      ref={(img) => {
        if (img?.complete && img.naturalWidth && state === "loading") setState("ready");
      }}
    />
  );
}

/** The wide size that fits the screen, for the slideshow to fetch early. */
export const backdropUrl = (path: string) => imageUrl(path, matchMedia("(max-width: 759px)").matches ? "w780" : "w1280");

/** A wash of a title's colours. Its smallest artwork, stretched, is soft already: a live blur makes phones stutter. */
export function Wash({ title, className = "" }: { title: Title; className?: string }) {
  const path = title.backdrop ?? title.poster;
  return (
    <div className={`wt-backdrop ${className}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- static export: next/image cannot resize */}
      {path ? <img className="is-ready" src={imageUrl(path, title.backdrop ? "w300" : "w92")} alt="" decoding="async" draggable={false} /> : null}
    </div>
  );
}

/** Wide artwork behind a section; the poster, blurred, when there is none. */
export function Backdrop({ title, className = "" }: { title: Title; className?: string }) {
  const [ready, setReady] = useState(false);
  const path = title.backdrop ?? title.poster;
  if (!path) return <div className={`wt-backdrop ${className}`} aria-hidden="true" />;
  return (
    <div className={`wt-backdrop ${title.backdrop ? "" : "is-soft"} ${className}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- static export: next/image cannot resize */}
      <img
        className={ready ? "is-ready" : ""}
        src={imageUrl(path, title.backdrop ? "w1280" : "w500")}
        srcSet={title.backdrop ? `${imageUrl(path, "w780")} 780w, ${imageUrl(path, "w1280")} 1280w` : undefined}
        sizes="(max-width: 759px) 50vw, 100vw"
        alt=""
        draggable={false}
        decoding="async"
        onLoad={() => setReady(true)}
        ref={(img) => {
          if (img?.complete && img.naturalWidth && !ready) setReady(true);
        }}
      />
    </div>
  );
}

export const RATINGS: { value: Rating; label: string; Icon: typeof Heart }[] = [
  { value: "loved", label: "Loved it", Icon: Heart },
  { value: "liked", label: "Liked it", Icon: ThumbsUp },
  { value: "okay", label: "It was okay", Icon: Meh },
  { value: "disliked", label: "Didn’t like it", Icon: ThumbsDown },
];

export function RatingButtons({ name, value, onRate }: { name: string; value?: Rating | null; onRate: (rating: Rating) => void }) {
  return (
    <div className="wt-actions" role="group" aria-label={`Rate ${name}`}>
      {RATINGS.map(({ value: rating, label, Icon }) => (
        <button
          key={rating}
          type="button"
          className={`wt-btn is-glass wt-rate is-${rating}`}
          aria-pressed={value === undefined ? undefined : value === rating}
          onClick={() => onRate(rating)}
        >
          <Icon aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
