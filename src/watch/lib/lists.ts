import { CANNES, CRITICS, NATIONAL, type ListRow } from "@watch/lib/list-data";
import type { BrowseQuery, Title } from "@watch/lib/types";

/** A list to work through: a published one with its films fixed here, or one TMDB makes from its members' ratings. */
export type FilmList = { id: string; label: string; heading: string; about: string; source?: { name: string; url: string } } & (
  | { rows: ListRow[] }
  | { best: Omit<BrowseQuery, "media" | "page" | "minVotes"> & { minVotes: number }; pages: number }
);

const CRIME_THRILLER = [80, 53];

export const LISTS: FilmList[] = [
  {
    id: "critics",
    label: "Critics’ top 100",
    heading: "The critics’ top 100",
    about: "The greatest films of all time, by the votes of 1,639 critics in 2022. Asked every ten years since 1952.",
    source: { name: "Sight and Sound", url: "https://www.bfi.org.uk/sight-and-sound/greatest-films-all-time" },
    rows: CRITICS,
  },
  {
    id: "cannes",
    label: "Cannes winners",
    heading: "Winners at Cannes",
    about: "Films that took the top prize at Cannes since 1946, newest first.",
    source: { name: "Festival de Cannes", url: "https://www.festival-cannes.com/en/" },
    rows: CANNES,
  },
  {
    id: "national",
    label: "India’s best",
    heading: "India’s best film, year by year",
    about: "Winners of the National Film Award for Best Feature Film, newest first.",
    source: { name: "National Film Awards", url: "https://en.wikipedia.org/wiki/National_Film_Award_for_Best_Feature_Film" },
    rows: NATIONAL,
  },
  {
    id: "loved",
    label: "Popular favourites",
    heading: "Popular favourites",
    about: "Widely known films with the highest ratings from TMDB members.",
    best: { minVotes: 5000 },
    pages: 5,
  },
  {
    id: "crime",
    label: "Crime thrillers",
    heading: "The best crime thrillers",
    about: "The highest rated crime thrillers on TMDB.",
    best: { genres: CRIME_THRILLER, minVotes: 1000 },
    pages: 5,
  },
  { id: "ml", label: "Malayalam", heading: "The best in Malayalam", about: "The highest rated Malayalam films on TMDB.", best: { lang: "ml", minVotes: 40 }, pages: 3 },
  { id: "ta", label: "Tamil", heading: "The best in Tamil", about: "The highest rated Tamil films on TMDB.", best: { lang: "ta", minVotes: 50 }, pages: 3 },
  { id: "hi", label: "Hindi", heading: "The best in Hindi", about: "The highest rated Hindi films on TMDB.", best: { lang: "hi", minVotes: 150 }, pages: 3 },
];

/** Enough to show and mark a film before TMDB has answered. */
export const bareTitle = ([id, title, year]: ListRow): Title => ({
  media: "movie", id, title, released: `${year}-01-01`, poster: null, genres: [], lang: "", score: 0, votes: 0, overview: "",
});

const place = (rows: ListRow[]) => new Map(rows.map((row) => [row[0], row]));
const critics = place(CRITICS);
const cannes = place(CANNES);
const national = place(NATIONAL);

/** The published lists a film is on, as reasons to watch it. */
export function honours(title: Title): string[] {
  if (title.media !== "movie") return [];
  const poll = critics.get(title.id);
  const palme = cannes.get(title.id);
  const award = national.get(title.id);
  return [
    ...(poll ? [`No. ${poll[3]} in the critics’ top 100 of all time`] : []),
    ...(palme ? [`Won the top prize at Cannes in ${palme[2]}`] : []),
    ...(award ? [`India’s National Award for best film, ${award[2]}`] : []),
  ];
}
