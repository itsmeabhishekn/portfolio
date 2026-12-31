"use client";

import { useEffect, useState } from "react";
import { Bookmark, Star } from "lucide-react";
import { imageUrl, Poster, RATINGS } from "@watch/components/art";
import { titleKey } from "@watch/lib/engine";
import type { NewFilm, Title } from "@watch/lib/types";
import { NEW_LANGS, type Catalog } from "@watch/lib/useCatalog";
import type { WatchLog } from "@watch/lib/useWatchLog";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayText = (on: string) => day.format(new Date(on));
/** Fewer votes than this say little about a film. */
const MIN_VOTES = 3;

/** Recent films that can be streamed in India, where, and how they are rated. */
export function NewFilms({ log, catalog, onOpen }: { log: WatchLog; catalog: Catalog; onOpen: (title: Title, note?: string) => void }) {
  const { newFilms, errors, loadNew } = catalog;
  const [lang, setLang] = useState("all");
  useEffect(() => void loadNew(), [loadNew]);

  const loading = !errors.new && NEW_LANGS.some(({ id }) => (lang === "all" || lang === id) && !newFilms[id]);
  const sortDay = (f: NewFilm) => f.since ?? f.title.released;
  const films = NEW_LANGS.flatMap(({ id }) => (lang === "all" || lang === id ? (newFilms[id] ?? []) : []))
    .filter((f) => log.entries.get(titleKey(f.title))?.state !== "skip")
    .sort((a, b) => sortDay(b).localeCompare(sortDay(a)));

  return (
    <section className="wt-page">
      <h1>New to stream</h1>
      <p className="wt-lead">Films from the last six months that you can stream in India.</p>
      <div className="wt-chips is-scroll" role="group" aria-label="Language">
        {[{ id: "all", label: "All" }, ...NEW_LANGS].map(({ id, label }) => (
          <button key={id} type="button" className="wt-chip" aria-pressed={lang === id} onClick={() => setLang(id)}>
            {label}
          </button>
        ))}
      </div>

      {errors.new ? (
        <p role="alert" className="wt-alert">
          {errors.new}{" "}
          <button type="button" className="wt-link" onClick={() => void loadNew()}>
            Try again
          </button>
        </p>
      ) : null}

      <ul className="wt-new">
        {films.map(({ title, since, services }) => {
          const entry = log.entries.get(titleKey(title));
          const rating = entry?.state === "seen" ? RATINGS.find((r) => r.value === entry.rating) : undefined;
          const saved = entry?.state === "want";
          return (
            <li key={titleKey(title)}>
              <button type="button" className="wt-new-open" onClick={() => onOpen(title)}>
                <Poster title={title} />
                <span className="wt-new-text">
                  <strong>{title.title}</strong>
                  <span>{since ? `Streaming since ${dayText(since)}` : title.released ? `Released ${dayText(title.released)}` : ""}</span>
                  {title.votes >= MIN_VOTES ? (
                    <span className="wt-new-score">
                      <Star aria-hidden="true" fill="currentColor" /> {title.score.toFixed(1)}
                      <small>
                        {title.votes.toLocaleString("en-IN")} votes
                      </small>
                    </span>
                  ) : (
                    <span>Not rated yet</span>
                  )}
                  <span className="wt-services">
                    {services.slice(0, 3).map(({ name, logo }) => (
                      <span key={name}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- static export: next/image cannot resize */}
                        {logo ? <img src={imageUrl(logo, "w92")} alt="" loading="lazy" decoding="async" /> : null}
                        {name}
                      </span>
                    ))}
                  </span>
                  {rating ? <span>You: {rating.label}</span> : null}
                </span>
              </button>
              {rating ? null : (
                <button
                  type="button"
                  className="wt-round is-bare"
                  aria-pressed={saved}
                  aria-label={`Save ${title.title} for later`}
                  onClick={() => log.answer(title, saved ? "unseen" : "want")}
                >
                  <Bookmark aria-hidden="true" fill={saved ? "currentColor" : "none"} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {loading ? (
        <p className="wt-facts" role="status">
          Finding new films…
        </p>
      ) : films.length === 0 && !errors.new ? (
        <p className="wt-facts">Nothing new in this language right now.</p>
      ) : null}
      <p className="wt-facts wt-source">
        Streaming services from <a href="https://www.justwatch.com/in">JustWatch</a>, ratings from TMDB.
      </p>
    </section>
  );
}
