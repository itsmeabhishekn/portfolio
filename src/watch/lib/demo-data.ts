import { addMonths, addToPool, titleKey, type Pool } from "@watch/lib/engine";
import type { BrowseQuery, Entry, Media, NewFilm, Rating, Relation, Title, TitleDetails } from "@watch/lib/types";

/* Sample data for ?demo=1. The short numbers only tie the lists below together; votes and scores are rough. */

type Row = [id: number, media: Media, title: string, released: string, lang: string, genres: number[], score: number, votes: number, seasons?: number];

const ROWS: Row[] = [
  [1, "movie", "Drishyam", "2013-12-19", "ml", [80, 18, 53], 8, 500],
  [2, "movie", "Drishyam 2", "2021-02-19", "ml", [80, 18, 53], 7.8, 350],
  [3, "movie", "Inception", "2010-07-16", "en", [28, 878, 12], 8.4, 36000],
  [4, "movie", "Interstellar", "2014-11-07", "en", [12, 18, 878], 8.4, 35000],
  [5, "movie", "The Prestige", "2006-10-20", "en", [18, 9648, 878], 8.2, 16000],
  [6, "movie", "3 Idiots", "2009-12-25", "hi", [18, 35], 8, 2400],
  [7, "movie", "PK", "2014-12-19", "hi", [35, 878], 7.6, 1300],
  [8, "tv", "Breaking Bad", "2008-01-20", "en", [18, 80], 8.9, 14000, 5],
  [9, "tv", "Better Call Saul", "2015-02-08", "en", [80, 18], 8.7, 5000, 6],
  [10, "tv", "Squid Game", "2021-09-17", "ko", [28, 9648, 18], 7.8, 14000, 3],
  [11, "movie", "Parasite", "2019-05-30", "ko", [35, 53, 18], 8.5, 18000],
  [12, "movie", "Memories of Murder", "2003-05-02", "ko", [80, 18, 53], 8.1, 4000],
  [13, "movie", "Your Name", "2016-08-26", "ja", [16, 10749, 18], 8.5, 11000],
  [14, "movie", "Spirited Away", "2001-07-20", "ja", [16, 10751, 14], 8.5, 16000],
  [15, "movie", "Kumbalangi Nights", "2019-02-07", "ml", [35, 18, 10751], 8, 200],
  [16, "movie", "Premam", "2015-05-29", "ml", [35, 10749], 7.8, 250],
  [17, "movie", "Bangalore Days", "2014-05-30", "ml", [35, 18, 10749], 7.9, 200],
  [18, "movie", "Vikram", "2022-06-03", "ta", [28, 80, 53], 7.5, 400],
  [19, "movie", "Kaithi", "2019-10-25", "ta", [28, 80, 53], 7.8, 300],
  [20, "movie", "RRR", "2022-03-24", "te", [28, 12, 18], 7.7, 1400],
  [21, "movie", "The Dark Knight", "2008-07-16", "en", [18, 28, 80, 53], 8.5, 33000],
  [22, "movie", "Shutter Island", "2010-02-19", "en", [18, 53, 9648], 8.2, 24000],
  [23, "movie", "Knives Out", "2019-11-27", "en", [35, 80, 9648], 7.8, 13000],
  [24, "movie", "Andhadhun", "2018-10-05", "hi", [80, 53, 35], 7.6, 500],
  [25, "tv", "Dark", "2017-12-01", "de", [80, 18, 878, 9648], 8.4, 6700, 3],
  [26, "movie", "The Nun", "2018-09-07", "en", [27, 9648, 53], 5.9, 7000],
];

/** TMDB id, poster, backdrop, one line about it. */
const ART: Record<number, [id: number, poster: string, backdrop: string, overview: string]> = {
  1: [244049, "/gPBldHTnqpgsrnDnSrAlFwE6Q1t.jpg", "/nfvhcV8nGxUNACz3Tde6eo5MwSk.jpg", "A cable operator with a love of films goes to great lengths to protect his family."],
  2: [706872, "/8RJBCUGE27LX06tAES4jTELN0KA.jpg", "/2C6yyoCStz7jcwjINdJTF5zAbi4.jpg", "Years later the case is still open, and the family’s secret is harder to keep."],
  3: [27205, "/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg", "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg", "A thief who steals ideas from dreams is asked to plant one instead."],
  4: [157336, "/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg", "/8sNiAPPYU14PUepFNeSNGUTiHW.jpg", "As Earth fails, a pilot leaves his children behind to look for another home among the stars."],
  5: [1124, "/Ag2B2KHKQPukjH7WutmgnnSNurZ.jpg", "/qc9zR02j2apoEwMdptMYBoAFYUC.jpg", "Two rival magicians in London will give up anything to outdo each other."],
  6: [20453, "/66A9MqXOyVFCssoloscw79z8Tew.jpg", "/u7kuUaySqXBVAtqEl9vkTkAzHV9.jpg", "Three friends survive engineering college, and one of them changes how the others see life."],
  7: [297222, "/z2x2Y4tncefsIU7h82gmUM5vnBJ.jpg", "/gxfvtq5eYiClS2X7hxAAPBNrbWA.jpg", "A stranger with no name and too many questions turns a country’s beliefs upside down."],
  8: [1396, "/anFx9aTOOYqgS3v7x3R84Kz67ly.jpg", "/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg", "A chemistry teacher with nothing left to lose starts cooking."],
  9: [60059, "/fC2HDm5t0kHl7mTm7jxMR31b7by.jpg", "/rfxryDIv8huejujg4JueDJx8zCz.jpg", "Before he was Saul Goodman, he was Jimmy McGill, a small-time lawyer trying to do right."],
  10: [93405, "/1QdXdRYfktUSONkl1oD5gc6Be0s.jpg", "/2meX1nMdScFOoV4370rqHWKmXhY.jpg", "Hundreds of people in debt play children’s games for a fortune."],
  11: [496243, "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg", "/hiKmpZMGZsrkA3cdce8a7Dpos1j.jpg", "A poor family talks its way into a rich household, one job at a time."],
  12: [11423, "/jcgUjx1QcupGzjntTVlnQ15lHqy.jpg", "/6Kn6qW3an3DkPl3MahWemTzrjCt.jpg", "Two detectives with clashing methods hunt a killer in a small Korean town."],
  13: [372058, "/vfJFJPepRKapMd5G2ro7klIRysq.jpg", "/mMtUybQ6hL24FXo0F3Z4j2KG7kZ.jpg", "Two teenagers who have never met start waking up in each other’s lives."],
  14: [129, "/jUo8cNmU400WtZiJss45HNXlQ2e.jpg", "/mSDsSDwaP3E7dEfUPWy4J0djt4O.jpg", "A girl lost in a world of spirits works in a bathhouse to win her parents back."],
  15: [575351, "/lJ3RvIirE2C7gdBKvPRaoQ3iCo2.jpg", "/sbvMZYlGrPSkZ08TIrV6pqwO0ST.jpg", "Four brothers in a fishing village learn how to be a family."],
  16: [341895, "/wfMgsfDrtouYOM6MbrkHtU96Xij.jpg", "/thnlXcuBrYHRyNPRsi3frKVedY1.jpg", "One man, three loves, and the years in between."],
  17: [268660, "/iFMyZw1DTGvZ8hPa0eTseSFiRT1.jpg", "/VmVJtd0hhQ7NpH3lykSv40Udic.jpg", "Three cousins move to Bangalore and find out what they want."],
  18: [743563, "/774UV1aCURb4s4JfEFg3IEMu5Zj.jpg", "/dkIX4dSMuVqjfrPGunBJUR7K3LQ.jpg", "An agent on the trail of masked killers finds an old legend behind the mask."],
  19: [587030, "/hOF9CgPsy9aLr5GJEBESC8MEXFy.jpg", "/seTFDq1iKyJ6YHr7HePbC20DMsy.jpg", "A freed prisoner has one night to drive a truck of poisoned police officers to hospital."],
  20: [579974, "/wE0I6efAW4cDDmZQWtwZMOW44EJ.jpg", "/i0Y0wP8H6SRgjr6QmuwbtQbS24D.jpg", "Two men on opposite sides of a revolution become friends before they know it."],
  21: [155, "/qJ2tW6WMUDux911r6m7haRef0WH.jpg", "/cfT29Im5VDvjE0RpyKOSdCKZal7.jpg", "Gotham’s protector meets a criminal who only wants to watch it burn."],
  22: [11324, "/nrmXQ0zcZUL8jFLrakWc90IR8z9.jpg", "/rbZvGN1A1QyZuoKzhCw8QPmf2q0.jpg", "A marshal looks for a missing patient on an island that hides more than her."],
  23: [546554, "/pThyQovXQrw2m0s9x82twj48Jq4.jpg", "/4HWAQu28e2yaWrtupFPGFkdNU7V.jpg", "A famous writer is dead, and everybody in the house has a reason to lie."],
  24: [534780, "/cAtK4YBeVxObK9mZqQfNaVWAFAM.jpg", "/73aKTjdQ46jpv3InqNVnV76Nl0K.jpg", "A pianist who may not be blind walks in on a murder."],
  25: [70523, "/wiiyc3m6HKaQhFBYeuM7ySCNQsG.jpg", "/3jDXL4Xvj3AzDOF6UH1xeyHW8MH.jpg", "A missing child leads four families to a secret that spans generations."],
  26: [439079, "/sFC1ElvoKGdHJIWRpNB3xWJ9lJA.jpg", "/cMnVmutb5mVgIBeiMOncAbwNjvG.jpg", "A priest and a novice look into a death at a remote abbey."],
};

const TITLES = new Map(
  ROWS.map(([row, media, title, released, lang, genres, score, votes, seasons]): [number, Title] => {
    const [id, poster, backdrop, overview] = ART[row];
    return [row, { media, id, title, released, lang, genres, score, votes, poster, backdrop, overview, ...(seasons ? { seasons } : {}) }];
  }),
);

const DIRECTORS: Record<number, string> = {
  1: "Jeethu Joseph", 2: "Jeethu Joseph", 3: "Christopher Nolan", 4: "Christopher Nolan", 5: "Christopher Nolan", 6: "Rajkumar Hirani",
  7: "Rajkumar Hirani", 11: "Bong Joon Ho", 12: "Bong Joon Ho", 13: "Makoto Shinkai", 14: "Hayao Miyazaki", 16: "Alphonse Puthren",
  17: "Anjali Menon", 18: "Lokesh Kanagaraj", 19: "Lokesh Kanagaraj", 20: "S. S. Rajamouli", 21: "Christopher Nolan", 22: "Martin Scorsese",
  23: "Rian Johnson", 24: "Sriram Raghavan",
};

const SEEN: [id: number, rating: Rating, monthsAgo: number, seasons?: number][] = [
  [1, "loved", 62],
  [3, "loved", 40],
  [6, "liked", 96],
  [8, "loved", 75, 5],
  [10, "liked", 38, 1],
  [11, "loved", 9],
  [14, "liked", 30],
  [26, "disliked", 50],
];

const LINKS: [from: number, relation: Relation, to: number][] = [
  [1, "series", 2],
  [1, "similar", 24],
  [3, "director", 4],
  [3, "director", 5],
  [3, "director", 21],
  [3, "similar", 22],
  [6, "director", 7],
  [8, "similar", 9],
  [11, "director", 12],
  [11, "similar", 23],
  [14, "similar", 13],
];

const keyOf = (row: number) => titleKey(TITLES.get(row)!);

export function demoEntries(today: string): Entry[] {
  const base = { snoozed_until: null, muted: false, picked_at: null, meta_at: `${today}T00:00:00Z` };
  return [
    ...SEEN.map(([id, rating, monthsAgo, seasons]): Entry => {
      const meta = TITLES.get(id)!;
      const viewings = [{ on: addMonths(today, -monthsAgo), about: true, memory: 3 }];
      return { ...base, media: meta.media, tmdb_id: meta.id, state: "seen", rating, viewings, seasons_seen: seasons ?? null, meta };
    }),
    { ...base, media: "movie", tmdb_id: TITLES.get(19)!.id, state: "want", rating: null, viewings: [], seasons_seen: null, meta: TITLES.get(19)! },
  ];
}

export function demoPool(): Pool {
  const related = LINKS.map(([from, relation, to]) => ({ from: keyOf(from), items: [{ relation, title: TITLES.get(to)! }] }));
  return addToPool(new Map(), [...TITLES.values()], related);
}

export function demoDetails(title: Title): TitleDetails {
  const key = titleKey(title);
  const near = LINKS.flatMap(([from, relation, to]) =>
    keyOf(from) === key ? [{ relation, title: TITLES.get(to)! }] : keyOf(to) === key ? [{ relation, title: TITLES.get(from)! }] : [],
  );
  const alike = [...TITLES.values()]
    .filter((t) => titleKey(t) !== key && !near.some((n) => n.title === t) && t.genres[0] === title.genres[0])
    .map((t) => ({ relation: "similar" as const, title: t }));
  const row = [...TITLES].find(([, t]) => titleKey(t) === key)?.[0];
  const example = NEW.find(([r]) => r === row);
  return {
    title,
    related: [...near, ...alike].slice(0, 8),
    trailer: null,
    director: (row && DIRECTORS[row]) || null,
    cast: [],
    services: example ? [{ name: example[1], logo: null }] : [],
  };
}

/** Not really new, and the services are examples: the demo has no live data. */
const NEW: [row: number, service: string, daysAgo: number][] = [
  [2, "Service A", 4],
  [15, "Service B", 19],
  [17, "Service A", 33],
  [18, "Service C", 8],
  [19, "Service B", 27],
  [24, "Service A", 12],
  [7, "Service C", 40],
  [23, "Service A", 6],
  [21, "Service B", 22],
];

export function demoNewFilms(lang: string, today: string): NewFilm[] {
  return NEW.flatMap(([row, name, daysAgo]) => {
    const title = TITLES.get(row)!;
    const since = new Date(Date.parse(today) - daysAgo * 86_400_000).toISOString().slice(0, 10);
    return title.lang === lang ? [{ title, since, services: [{ name, logo: null }] }] : [];
  });
}

export const demoBest = ({ lang, genres = [] }: Pick<BrowseQuery, "lang" | "genres">): Title[] =>
  [...TITLES.values()]
    .filter((t) => t.media === "movie" && (!lang || t.lang === lang) && genres.every((g) => t.genres.includes(g)))
    .sort((a, b) => b.score - a.score);
