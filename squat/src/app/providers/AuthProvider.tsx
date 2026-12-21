import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AuthContext, type AuthStatus } from "@/app/providers/auth-context";
import { clearCache } from "@/lib/queryCache";
import { pruneSnapshots, syncQueue } from "@/lib/sync";
import { applyAccountWeightUnit, getWeightUnit } from "@/lib/units";
import { api } from "@/services/api";
import { ApiError } from "@/services/api/client";
import {
  getDemoToken,
  onDemoTokenChange,
  onRejected,
  setDemoToken,
} from "@/services/api/session";
import {
  readSession,
  signInWithGoogle,
  storedSignIn,
  supabase,
} from "@/services/supabase";
import type { User } from "@/types/domain";

const USER_KEY = "squat.user";

/** The last confirmed user, so the app can open with no signal. */
function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    const parsed = raw === null ? null : (JSON.parse(raw) as Partial<User>);
    return parsed && typeof parsed.id === "string" && typeof parsed.displayName === "string"
      ? (parsed as User)
      : null;
  } catch {
    return null;
  }
}

function cacheUser(user: User | null): void {
  try {
    if (user === null) {
      localStorage.removeItem(USER_KEY);
    } else {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    }
  } catch {
    // Only costs the offline name.
  }
}

const REJECTED =
  "You're signed in, but Squat couldn't confirm it. Try again in a minute.";

/**
 * Signed in means one of two things: the Supabase session shared with the
 * portfolio's other apps, or Squat's read-only demo token, which wins while
 * the demo is open. Either way the API has the last word, through /auth/me.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Only the latest check may land: sign-in events can arrive back to back.
  const latest = useRef(0);

  const check = useCallback(async () => {
    const run = ++latest.current;
    const askedAt = Date.now();
    const land = (next: User | null, note: string | null = null) => {
      if (run !== latest.current) {
        return;
      }
      const before = readCachedUser();
      const switched = next !== null && before !== null && before.id !== next.id;
      if (next === null || switched) {
        // Another account (or none): nothing of the last one stays on screen.
        clearCache();
      }
      if (switched) {
        // The workout kept for offline use was the other lifter's. (On a
        // sign-out it stays: the same lifter may sign back in with no signal.)
        pruneSnapshots(null);
      }
      if (next !== null && !next.readOnly) {
        // The demo keeps its unit on the device; it cannot save one.
        applyAccountWeightUnit(next.weightUnit, askedAt);
      }
      syncQueue.setOwner(next?.id ?? null);
      cacheUser(next);
      setUser(next);
      setProblem(note);
      setStatus(next === null ? "anonymous" : "authenticated");
    };

    /**
     * No answer from the API (no signal, or the API is down or restarting): a
     * stored sign-in is still a signed-in lifter. Stay in the app with what the
     * device has, and check again once the connection is back.
     */
    const stayIn = () => {
      if (run !== latest.current) {
        return;
      }
      const cached = readCachedUser();
      const stored = storedSignIn();
      if (cached !== null && (stored === null || stored.email === cached.email)) {
        syncQueue.setOwner(cached.id);
        setUser(cached);
      } else {
        // Never confirmed on this device (or a different account): show who
        // is signed in; writes wait, unowned, until the API confirms them.
        syncQueue.setOwner(null);
        setUser({
          id: "",
          displayName: stored?.name ?? stored?.email ?? "Signed in",
          email: stored?.email ?? "",
          readOnly: false,
          weightUnit: getWeightUnit(),
        });
      }
      setProblem(null);
      setStatus("authenticated");
    };

    let hasSession = getDemoToken() !== null;
    let sessionEmail: string | null = null;
    if (!hasSession) {
      const read = await readSession();
      if (read.state === "unreachable") {
        // An expired token can't be renewed with no signal. That is still a
        // signed-in lifter, not a sign-out.
        stayIn();
        return;
      }
      hasSession = read.state === "signed-in";
      sessionEmail =
        read.state === "signed-in" ? (read.session.user.email ?? null) : null;
    }
    if (!hasSession) {
      land(null);
      return;
    }

    // Writes queued now belong to the last confirmed lifter, if the stored
    // sign-in is still theirs (the login is shared with the portfolio's other
    // apps, where another account may have signed in).
    const cached = readCachedUser();
    if (run === latest.current) {
      const same =
        cached !== null && (sessionEmail === null || sessionEmail === cached.email);
      syncQueue.setOwner(same ? cached.id : null);
      if (cached !== null && !same) {
        clearCache();
      }
    }

    // A stored session is trusted for the first paint: screens start loading
    // their data now instead of waiting on /auth/me. The API still has the last
    // word: a refused token sends the app back to login.
    if (run === latest.current) {
      setStatus((current) => (current === "loading" ? "authenticated" : current));
    }

    try {
      land(await api.auth.getCurrentUser());
    } catch (caught: unknown) {
      // Only a refusal is a sign-out. No signal, a server error, a restart
      // mid-deploy or an unreadable answer says nothing about the sign-in.
      const refused =
        caught instanceof ApiError &&
        caught.status >= 400 &&
        caught.status < 500 &&
        caught.status !== 408 &&
        caught.status !== 429;
      if (!refused) {
        stayIn();
        return;
      }
      land(null, getDemoToken() === null ? REJECTED : null);
    }
  }, []);

  useEffect(() => {
    if (supabase === null) {
      void check();
      return;
    }
    // Checked at once too: supabase-js sends its first event only after it has
    // tried to renew an expired token, which with no signal takes ~30 s.
    void check();
    // Fires once with the stored session (after any OAuth redirect in the URL is
    // read), then on every sign-in or sign-out, from this tab or another app's.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      // The first event repeats what the check above already read.
      if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") {
        return;
      }
      // Deferred: calling back into supabase-js inside this callback can deadlock.
      setTimeout(() => void check(), 0);
    });
    return () => subscription.unsubscribe();
  }, [check]);

  useEffect(() => onDemoTokenChange(() => void check()), [check]);

  // Confirms the session once a connection comes back (see the offline case).
  useEffect(() => {
    const onOnline = () => void check();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [check]);

  useEffect(
    () =>
      onRejected(() => {
        latest.current += 1;
        clearCache();
        syncQueue.setOwner(null);
        cacheUser(null);
        setUser(null);
        setProblem(REJECTED);
        setStatus("anonymous");
      }),
    [],
  );

  const signIn = useCallback(async () => {
    setProblem(null);
    await signInWithGoogle();
  }, []);

  const signInDemo = useCallback(async () => {
    setProblem(null);
    await api.auth.signInAsDemo();
    // setDemoToken already asked for a check; wait for it so callers see the result.
    await check();
  }, [check]);

  const signOut = useCallback(() => {
    if (getDemoToken() !== null) {
      setDemoToken(null);
      return;
    }
    // Signs out of every app on the site: the session is shared.
    void supabase?.auth.signOut();
  }, []);

  const value = useMemo(
    () => ({ status, user, problem, signIn, signInDemo, signOut }),
    [problem, signIn, signInDemo, signOut, status, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
