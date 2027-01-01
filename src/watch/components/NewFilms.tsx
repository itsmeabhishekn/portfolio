"use client";

import { useEffect, useState } from "react";
import { imageUrl } from "@watch/components/art";
import { FilmRow, Score } from "@watch/components/FilmRow";
import { titleKey } from "@watch/lib/engine";
import type { NewFilm, Title } from "@watch/lib/types";
import { isWanted } from "@watch/lib/unwanted";
import { NEW_LANGS, type Catalog } from "@watch/lib/useCatalog";
import type { WatchLog } from "@watch/lib/useWatchLog";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayText = (on: string) => day.format(new Date(on));

/** Recent films that can be streamed in India, where, and how they are rated. */
export function NewFilms({ log, catalog, onOpen }: { log: WatchLog; catalog: Catalog; onOpen: (title: Title, note?: string) => void }) {
  const { newFilms, errors, loadNew } = catalog;
  const [lang, setLang] = useState("all");
  useEffect(() => void loadNew(), [loadNew]);

  const loading = !errors.new && NEW_LANGS.some(({ id }) => (lang === "all" || lang === id) && !newFilms[id]);
  const sortDay = (f: NewFilm) => f.since ?? f.title.released;
  const films = NEW_LANGS.flatMap(({ id }) => (lang === "all" || lang === id ? (newFilms[id] ?? []) : []))
    .filter(({ title }) => {
      const state = log.entries.get(titleKey(title))?.state;
      return state !== "skip" && (isWanted(title) || state === "seen");
    })
    .sort((a, b) => sortDay(b).localeCompare(sortDay(a)));

  return (
    <>
      <h1 className="wt-sr">New to stream</h1>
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
        {films.map(({ title, since, services }) => (
          <FilmRow key={titleKey(title)} title={title} log={log} onOpen={onOpen}>
            <span>{since ? `Streaming since ${dayText(since)}` : title.released ? `Released ${dayText(title.released)}` : ""}</span>
            <Score title={title} />
            <span className="wt-services">
              {services.slice(0, 3).map(({ name, logo }) => (
                <span key={name}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- static export: next/image cannot resize */}
                  {logo ? <img src={imageUrl(logo, "w92")} alt="" loading="lazy" decoding="async" /> : null}
                  {name}
                </span>
              ))}
            </span>
          </FilmRow>
        ))}
      </ul>
      {loading ? (
        <p className="wt-facts" role="status">
          Finding new films…
        </p>
      ) : films.length === 0 && !errors.new ? (
        <p className="wt-facts">Nothing new in this language right now.</p>
      ) : null}
      <p className="wt-facts wt-source">
        Streaming services from <a href="https://www.justwatch.com/in">JustWatch</a>, ratings from TMDB. Films from the last six months, in India.
      </p>
    </>
  );
}
