"use client";

import { useDeferredValue, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { Bookmark, History as HistoryIcon, Layers, ListChecks, Sparkles, Tv } from "lucide-react";
import { APPS_HUB_PATH } from "@/data/apps";
import { isDemoUrl, setDemoUrl, subscribeDemo } from "@/lib/demo";
import { signInWithGoogle, useAuthSession } from "@/lib/supabase/auth";
import { getSupabase } from "@/lib/supabase/client";
import { isConfigured } from "@/lib/supabase/config";
import { dayKey } from "@htracker/lib/dates";
import { Deck } from "@watch/components/Deck";
import { History } from "@watch/components/History";
import { LastAnswerBar } from "@watch/components/LastAnswerBar";
import { Lists } from "@watch/components/Lists";
import { NewFilms } from "@watch/components/NewFilms";
import { Saved } from "@watch/components/Saved";
import { TitleDialog, type Opened } from "@watch/components/TitleDialog";
import { Tonight } from "@watch/components/Tonight";
import type { Title } from "@watch/lib/types";
import { useCatalog } from "@watch/lib/useCatalog";
import { useWatchLog } from "@watch/lib/useWatchLog";

const APP_PATH = "/watch/";

type Status = "boot" | "setup" | "guest" | "blocked" | "ready" | "error";

const VIEWS = [
  { id: "tonight", label: "For you", Icon: Sparkles },
  { id: "new", label: "New", Icon: Tv },
  { id: "lists", label: "Lists", Icon: ListChecks },
  { id: "deck", label: "Seen it?", Icon: Layers },
  { id: "saved", label: "Saved", Icon: Bookmark },
  { id: "history", label: "History", Icon: HistoryIcon },
] as const;
type View = (typeof VIEWS)[number]["id"];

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
        <Link href={APPS_HUB_PATH} className="wt-header-link">
          Apps
        </Link>
        {end}
      </div>
    </header>
  );
}

function WatchBoard({ supabase, userId, email, onExit }: { supabase: SupabaseClient | null; userId: string; email?: string; onExit: () => void }) {
  const [today, setToday] = useState(() => dayKey());
  const [view, setView] = useState<View>("tonight");
  // The tab lights up at once; its page follows without holding up the tap.
  const scene = useDeferredValue(view);
  const [opened, setOpened] = useState<Opened | null>(null);
  const log = useWatchLog(supabase, userId, today);
  const catalog = useCatalog(supabase, today);

  useEffect(() => {
    const timer = setInterval(() => setToday(dayKey()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const open = (title: Title, note?: string) => setOpened({ title, note });
  const go = (next: View) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const saved = [...log.entries.values()].filter((e) => e.state === "want").length;

  return (
    <>
      <Header
        end={
          <button type="button" className="wt-header-link" title={email ? `Signed in as ${email}` : undefined} onClick={onExit}>
            {supabase ? "Sign out" : "Exit demo"}
          </button>
        }
      >
        <nav className="wt-views" aria-label="Watch log">
          {VIEWS.map(({ id, label, Icon }) => (
            <button key={id} type="button" className="wt-view" aria-current={view === id ? "page" : undefined} onClick={() => go(id)}>
              <Icon aria-hidden="true" />
              {label}
              {id === "saved" && saved ? <span className="wt-count">{saved}</span> : null}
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
          <div key={scene} className="wt-scene">
            {scene === "tonight" ? (
              <Tonight
                log={log}
                today={today}
                storageKey={supabase ? `watch:shown:${userId}` : null}
                dialogOpen={opened !== null}
                onOpen={open}
                onQuiz={() => go("deck")}
              />
            ) : scene === "new" ? (
              <NewFilms log={log} catalog={catalog} onOpen={open} />
            ) : scene === "lists" ? (
              <Lists log={log} catalog={catalog} onOpen={open} />
            ) : scene === "deck" ? (
              <Deck log={log} paused={opened !== null} />
            ) : scene === "saved" ? (
              <Saved log={log} onOpen={open} />
            ) : (
              <History log={log} supabase={supabase} onOpen={open} />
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
