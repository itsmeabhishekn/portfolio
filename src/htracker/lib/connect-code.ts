/**
 * The code a widget asks to be approved with, from /htracker/?connect=K7M42P.
 * Kept for the tab's session, because signing in with Google drops the query.
 * Store contract for useSyncExternalStore; the server snapshot is "".
 */
const PARAM = "connect";
const KEY = "htracker:connect";
const listeners = new Set<() => void>();

/** "k7m-42p " and "K7M42P" are the same code. */
export function cleanCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

/** K7M-42P, as the device shows it. */
export function showCode(code: string): string {
  return code.length > 3 ? `${code.slice(0, 3)}-${code.slice(3)}` : code;
}

export function readConnectCode(): string {
  const fromUrl = cleanCode(new URLSearchParams(window.location.search).get(PARAM) ?? "");
  try {
    if (fromUrl) sessionStorage.setItem(KEY, fromUrl);
    return fromUrl || (sessionStorage.getItem(KEY) ?? "");
  } catch {
    return fromUrl; // storage blocked: works unless signing in comes first
  }
}

export function subscribeConnectCode(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("popstate", onChange);
  };
}

export function clearConnectCode() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
  const url = new URL(window.location.href);
  url.searchParams.delete(PARAM);
  window.history.replaceState(null, "", url);
  for (const listener of listeners) listener();
}
