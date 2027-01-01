"use client";

import { useDeferredValue, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { Clapperboard, Compass, Layers, LayoutGrid, LogOut, Search, Sparkles } from "lucide-react";
import { APPS_HUB_PATH } from "@/data/apps";
import { isDemoUrl, setDemoUrl, subscribeDemo } from "@/lib/demo";
import { signInWithGoogle, useAuthSession } from "@/lib/supabase/auth";
import { getSupabase } from "@/lib/supabase/client";
import { isConfigured } from "@/lib/supabase/config";
import { dayKey } from "@htracker/lib/dates";
import { Deck } from "@watch/components/Deck";
import { History } from "@watch/components/History";
import { LastAnswerBar } from "@watch/components/LastAnswerBar";
import { ListCards, ListPage } from "@watch/components/Lists";
import { NewFilms } from "@watch/components/NewFilms";
import { Saved } from "@watch/components/Saved";
import { SearchPage } from "@watch/components/SearchPage";
import { TitleDialog, type Opened } from "@watch/components/TitleDialog";
import { Tonight } from "@watch/components/Tonight";
import type { Title } from "@watch/lib/types";
import { useCatalog } from "@watch/lib/useCatalog";
import { useWatchLog } from "@watch/lib/useWatchLog";

const APP_PATH = "/watch/";

type Status = "boot" | "setup" | "guest" | "blocked" | "ready" | "error";

const VIEWS = [
  { id: "tonight", label: "For you", Icon: Sparkles },
  { id: "discover", label: "Discover", Icon: Compass },
  { id: "deck", label: "Seen it?", Icon: Layers },
  { id: "mine", label: "My films", Icon: Clapperboard },
] as const;

/** Where you are. Kept in the browser's history, so its back button and swipe work inside the app. */
type Place =
  | { view: "tonight" }
  | { view: "deck" }
  | { view: "discover"; part: "new" | "lists"; list?: string }
  | { view: "mine"; part: "saved" | "history" }
  | { view: "search"; query: string };
const HOME: Place = { view: "tonight" };
/** What a tab opens first. */
const ENTRY: Record<(typeof VIEWS)[number]["id"], Place> = {
  tonight: HOME,
  discover: { view: "discover", part: "new" },
  deck: { view: "deck" },
  mine: { view: "mine", part: "saved" },
};
const placeOf = (state: unknown): Place => (state as { watch?: Place } | null)?.watch ?? HOME;

/** Sign-in and access; the log itself is in WatchBoard. */
export function WatchApp() {
  const supabase = useMemo(() => getSupabase(), []);
  const [status, setStatus] = useState<Status>(isConfigured && supabase ? "boot" : "setup");
  const [userId, setUserId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const demo = useSyncExternalStore(subscribeDemo, isDemoUrl, () => false);

  const session = useAuthSession({
    supabase,
    enabled: !demo,
    anyAccount: true,
    onChange(event) {
      if (event.kind === "guest") {
        setUserId(null);
        setStatus("guest");
        return;
      }
      const uid = event.session.user.id;
      if (uid === userId) return;
      setUserId(uid);
      // Outside the auth callback: Supabase holds its lock while that runs.
      setTimeout(() => void checkAccess(), 0);
    },
  });

  async function checkAccess() {
    if (!supabase) return;
    const { data, error } = await supabase.rpc("watch_is_allowed");
    if (error) {
      setMessage(error.message);
      setStatus("error");
    } else setStatus(data === true ? "ready" : "blocked");
  }

  async function signIn() {
    if (!supabase) return;
    setBusy(true);
    const error = await signInWithGoogle(supabase, APP_PATH);
    if (error) {
      setMessage(error);
      setStatus("error");
      setBusy(false);
    }
  }

  const signOut = () => void supabase?.auth.signOut();
  const signOutButton = (
    <button className="wt-btn is-glass" type="button" onClick={signOut}>
      Sign out
    </button>
  );
  const demoButton = (
    <button className="wt-btn is-glass" type="button" onClick={() => setDemoUrl(true)}>
      Explore the demo
    </button>
  );

  if (demo) return <WatchBoard key="demo" supabase={null} userId="demo" onExit={() => setDemoUrl(false)} />;
  if (status === "ready" && userId) {
    return <WatchBoard key={userId} supabase={supabase} userId={userId} email={session?.user.email} onExit={signOut} />;
  }

  return (
    <>
      <Header />
      <main className="wt-gate">
        {status === "boot" || status === "ready" ? <p className="wt-splash">What to watch</p> : null}
        {status === "setup" ? (
          <Gate title="Supabase keys are missing" actions={demoButton}>
            Copy .env.example to .env.local, add your project URL and anon key, then restart npm run dev.
          </Gate>
        ) : null}
        {status === "guest" ? (
          <Gate
            title="Sign in"
            actions={
              <>
                <button className="wt-btn is-solid" type="button" onClick={() => void signIn()} disabled={busy}>
                  Continue with Google
                </button>
                {demoButton}
              </>
            }
          >
            Accounts are invite-only. Sign in with the Google account that was added for you.
          </Gate>
        ) : null}
        {status === "blocked" ? (
          <Gate title="This account is not invited" actions={signOutButton}>
            Signed in as {session?.user.email}. Ask for that address to be added, or switch Google accounts.
          </Gate>
        ) : null}
        {status === "error" ? (
          <Gate title="The watch log failed to load" actions={signOutButton}>
            {message}
          </Gate>
        ) : null}
      </main>
    </>
  );
}

function Gate({ title, actions, children }: { title: string; actions: ReactNode; children: ReactNode }) {
  return (
    <section className="wt-empty">
      <h1>{title}</h1>
      <p>{children}</p>
      <div className="wt-actions">{actions}</div>
    </section>
  );
}

/** Clear over the artwork, solid once the page scrolls. */
function Header({ children, end }: { children?: ReactNode; end?: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > 24);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  return (
    <header className={`wt-header ${scrolled ? "is-solid" : ""}`}>
      <span className="wt-brand">What to watch</span>
      {children}
      <div className="wt-header-end">
        <Link href={APPS_HUB_PATH} className="wt-header-link" aria-label="Apps">
          <LayoutGrid aria-hidden="true" />
          <span>Apps</span>
        </Link>
        {end}
      </div>
    </header>
  );
}

function WatchBoard({ supabase, userId, email, onExit }: { supabase: SupabaseClient | null; userId: string; email?: string; onExit: () => void }) {
  const [today, setToday] = useState(() => dayKey());
  const [place, setPlace] = useState<Place>(() => placeOf(history.state));
  // The tab lights up at once; its page follows without holding up the tap.
  const scene = useDeferredValue(place);
  const [opened, setOpened] = useState<Opened | null>(null);
  const log = useWatchLog(supabase, userId, today);
  const catalog = useCatalog(supabase, today);

  useEffect(() => {
    const timer = setInterval(() => setToday(dayKey()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const open = (title: Title, note?: string) => setOpened({ title, note });
  useEffect(() => {
    const back = (event: PopStateEvent) => setPlace(placeOf(event.state));
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const go = (next: Place) => {
    // The same place again is only a way to the top.
    if (JSON.stringify(next) !== JSON.stringify(place)) {
      history.pushState({ watch: next }, "");
      setPlace(next);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const search = (query: string) => go({ view: "search", query });
  const saved = [...log.entries.values()].filter((e) => e.state === "want").length;

  return (
    <>
      <Header
        end={
          <>
            <button type="button" className="wt-header-link is-search" aria-label="Search" aria-current={place.view === "search" ? "page" : undefined} onClick={() => search("")}>
              <Search aria-hidden="true" />
              <span>Search</span>
            </button>
            <button type="button" className="wt-header-link" aria-label={supabase ? "Sign out" : "Exit demo"} title={email ? `Signed in as ${email}` : undefined} onClick={onExit}>
              <LogOut aria-hidden="true" />
              <span>{supabase ? "Sign out" : "Exit demo"}</span>
            </button>
          </>
        }
      >
        <nav className="wt-views" aria-label="Watch log">
          {VIEWS.map(({ id, label, Icon }) => (
            <button key={id} type="button" className="wt-view" aria-current={place.view === id ? "page" : undefined} onClick={() => go(ENTRY[id])}>
              <Icon aria-hidden="true" />
              {label}
              {id === "mine" && saved ? <span className="wt-count">{saved}</span> : null}
            </button>
          ))}
        </nav>
      </Header>

      <main className="wt-main">
        {log.message || log.poolError ? (
          <p role="alert" className="wt-alert is-floating">
            {log.message || log.poolError}{" "}
            {log.message ? (
              <button type="button" className="wt-link" onClick={() => log.setMessage("")}>
                Dismiss
              </button>
            ) : (
              <button type="button" className="wt-link" onClick={() => void (log.loaded ? log.fetchMore() : log.start())}>
                Try again
              </button>
            )}
          </p>
        ) : null}

        {!log.loaded ? (
          log.poolError ? null : <p className="wt-splash">What to watch</p>
        ) : (
          <div key={`${scene.view} ${"part" in scene ? scene.part : ""} ${"list" in scene ? "list" : ""}`} className="wt-scene">
            {scene.view === "tonight" ? (
              <Tonight
                log={log}
                today={today}
                storageKey={supabase ? `watch:shown:${userId}` : null}
                dialogOpen={opened !== null}
                onOpen={open}
                onQuiz={() => go(ENTRY.deck)}
              />
            ) : scene.view === "deck" ? (
              <Deck log={log} paused={opened !== null} onOpen={open} />
            ) : scene.view === "search" ? (
              <SearchPage key={scene.query} log={log} supabase={supabase} start={scene.query} onOpen={open} />
            ) : scene.view === "mine" ? (
              <section className="wt-page">
                <Parts
                  label="My films"
                  value={scene.part}
                  options={[
                    { id: "saved", label: saved ? `Saved (${saved})` : "Saved" },
                    { id: "history", label: "History" },
                  ]}
                  onPick={(part) => go({ view: "mine", part })}
                />
                {scene.part === "saved" ? <Saved log={log} onOpen={open} /> : <History log={log} onOpen={open} onSearch={search} />}
              </section>
            ) : scene.list ? (
              <ListPage
                id={scene.list}
                log={log}
                catalog={catalog}
                onOpen={open}
                onPick={(list) => go({ view: "discover", part: "lists", list })}
                onBack={() => go({ view: "discover", part: "lists" })}
              />
            ) : (
              <section className="wt-page">
                <Parts
                  label="Discover"
                  value={scene.part}
                  options={[
                    { id: "new", label: "New to stream" },
                    { id: "lists", label: "Lists" },
                  ]}
                  onPick={(part) => go({ view: "discover", part })}
                />
                {scene.part === "new" ? (
                  <NewFilms log={log} catalog={catalog} onOpen={open} />
                ) : (
                  <ListCards log={log} catalog={catalog} onPick={(list) => go({ view: "discover", part: "lists", list })} />
                )}
              </section>
            )}
          </div>
        )}
      </main>

      <LastAnswerBar log={log} today={today} />
      {opened ? <TitleDialog opened={opened} log={log} today={today} onOpen={open} onClose={() => setOpened(null)} /> : null}
      <footer className="wt-credit">
        {supabase ? null : "This is a demo with sample data: nothing you do here is saved. "}
        Film data and artwork from <a href="https://www.themoviedb.org/">TMDB</a>. This product uses the TMDB API but is not endorsed or
        certified by TMDB.
      </footer>
    </>
  );
}

/** The two halves of a tab. */
function Parts<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; label: string }[]; onPick: (id: T) => void }) {
  return (
    <div className="wt-parts" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
