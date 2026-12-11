import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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
