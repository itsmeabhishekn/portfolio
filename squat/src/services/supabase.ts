import {
  createClient,
  isAuthRetryableFetchError,
  type Session,
  type SupabaseClient,
} from "@supabase/supabase-js";

/**
 * The portfolio's Supabase project: the one login shared by Squat, the habit
 * tracker and the job tracker. Same URL, same origin, so the same stored
 * session — signing in or out in any of them applies to all.
 *
 * Options match the portfolio's client (src/lib/supabase/client.ts) so either
 * app can read what the other wrote.
 */
function create(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) {
    return null;
  }
  return createClient(url, key, {
    auth: {
      persistSession: true,
      detectSessionInUrl: true,
      flowType: "implicit",
      // Navigator Web Locks can deadlock and leave auth init pending forever.
      lockAcquireTimeout: 2_000,
    },
  });
}

export const supabase = create();

/**
 * The stored sign-in, or why there is none to use right now. "unreachable"
 * means a stored session that can't be confirmed: its token expired and there
 * is no signal to renew it. supabase-js keeps it and retries for up to ~30 s,
 * so with no signal the answer is not waited for.
 */
export type SessionRead =
  | { state: "signed-in"; session: Session }
  | { state: "signed-out" }
  | { state: "unreachable" };

const UNREACHABLE = { state: "unreachable" } as const;

function waitLimitMs(): number {
  return typeof navigator !== "undefined" && navigator.onLine === false
    ? 1_500
    : 8_000;
}

export async function readSession(): Promise<SessionRead> {
  if (supabase === null) {
    return { state: "signed-out" };
  }
  let timer = 0;
  const timeout = new Promise<typeof UNREACHABLE>((resolve) => {
    timer = window.setTimeout(() => resolve(UNREACHABLE), waitLimitMs());
  });
  const read = supabase.auth.getSession().then(({ data, error }): SessionRead => {
    if (data.session !== null) {
      return { state: "signed-in", session: data.session };
    }
    return error !== null && isAuthRetryableFetchError(error)
      ? UNREACHABLE
      : { state: "signed-out" };
  });
  try {
    return await Promise.race([read, timeout]);
  } finally {
    window.clearTimeout(timer);
  }
}

/** Google sign-in through Supabase. Leaves the page; comes back to Squat's home. */
export async function signInWithGoogle(): Promise<void> {
  if (supabase === null) {
    throw new Error(
      "Sign-in is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY and rebuild.",
    );
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) {
    throw new Error(error.message);
  }
}
