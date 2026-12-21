import { STORAGE_KEYS } from "@/config/app";
import { readSession, tokenWaitMs } from "@/services/supabase";

type Listener = () => void;

const demoListeners = new Set<Listener>();
const rejectedListeners = new Set<Listener>();

// Sessions from the Google sign-in era are refused by the API; drop them.
localStorage.removeItem(STORAGE_KEYS.legacySessionToken);

let demoToken: string | null = localStorage.getItem(STORAGE_KEYS.demoToken);

/**
 * The bearer token for the next request: the read-only demo token when the
 * demo is open, else the shared Supabase session's access token (refreshed by
 * supabase-js when it is close to expiry).
 */
export async function getAccessToken(): Promise<string | null> {
  if (demoToken !== null) {
    return demoToken;
  }
  // With no signal an expired token can't be renewed, and asking would wait
  // ~30 s on retries; the request fails offline either way. Online it waits:
  // a request sent without its token would be refused.
  const read = await readSession(tokenWaitMs());
  return read.state === "signed-in" ? read.session.access_token : null;
}

export function getDemoToken(): string | null {
  return demoToken;
}

export function setDemoToken(next: string | null): void {
  demoToken = next;
  if (next === null) {
    localStorage.removeItem(STORAGE_KEYS.demoToken);
  } else {
    localStorage.setItem(STORAGE_KEYS.demoToken, next);
  }
  for (const listener of demoListeners) {
    listener();
  }
}

export function onDemoTokenChange(listener: Listener): () => void {
  demoListeners.add(listener);
  return () => {
    demoListeners.delete(listener);
  };
}

/**
 * The API refused a Supabase token. The shared session is left alone (it also
 * signs in the portfolio's other apps); Squat just goes back to its login.
 */
export function reportRejected(): void {
  for (const listener of rejectedListeners) {
    listener();
  }
}

export function onRejected(listener: Listener): () => void {
  rejectedListeners.add(listener);
  return () => {
    rejectedListeners.delete(listener);
  };
}
