"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { authRedirectUrl, isAllowedEmail } from "@/lib/supabase/config";

/**
 * One Supabase session is shared by every app on this origin: it lives in
 * localStorage under the project's key, so signing in or out in one app
 * applies to all of them, open tabs included.
 */
export type AuthEvent =
  | { kind: "guest" }
  | { kind: "blocked"; session: Session }
  | { kind: "allowed"; session: Session };

/**
 * Follows the shared session and reports each change. Off while `enabled` is
 * false (demo mode); turning it back on replays the current session.
 */
export function useAuthSession({
  supabase,
  enabled,
  anyAccount = false,
  onChange,
}: {
  supabase: SupabaseClient | null;
  enabled: boolean;
  /** Report every signed-in account as allowed; the app checks access itself. */
  anyAccount?: boolean;
  onChange: (event: AuthEvent) => void;
}): Session | null {
  const [session, setSession] = useState<Session | null>(null);
  const report = useEffectEvent(onChange);

  useEffect(() => {
    if (!supabase || !enabled) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) report({ kind: "guest" });
      else if (!anyAccount && !isAllowedEmail(next.user.email)) report({ kind: "blocked", session: next });
      else report({ kind: "allowed", session: next });
    });
    return () => subscription.unsubscribe();
  }, [anyAccount, enabled, supabase]);

  return session;
}

/** Google sign-in that comes back to `returnPath`. Resolves to an error message, or null. */
export async function signInWithGoogle(
  supabase: SupabaseClient,
  returnPath: string,
): Promise<string | null> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: authRedirectUrl(returnPath),
      queryParams: { prompt: "select_account" },
    },
  });
  return error?.message ?? null;
}
