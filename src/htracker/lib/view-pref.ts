/**
 * Remembers the last dashboard view (Habits or Tasks) in localStorage.
 * Store contract for useSyncExternalStore:
 *   const view = useSyncExternalStore(subscribeView, readView, () => "habits");
 * The server snapshot is "habits", so the static prerender never differs.
 */
export type DashboardView = "habits" | "tasks";

const KEY = "htracker:view";
const listeners = new Set<() => void>();

/** In-memory copy, so switching still works when storage is blocked. */
let current: DashboardView | null = null;

export function readView(): DashboardView {
  if (current === null) {
    try {
      current = localStorage.getItem(KEY) === "tasks" ? "tasks" : "habits";
    } catch {
      current = "habits"; // storage blocked (private mode, policy)
    }
  }
  return current;
}

export function subscribeView(onChange: () => void): () => void {
  listeners.add(onChange);
  // Another tab switched views: re-read storage.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    current = null;
    onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveView(view: DashboardView): void {
  current = view;
  try {
    localStorage.setItem(KEY, view);
  } catch {
    // Not remembered across visits; the in-memory switch still works.
  }
  for (const listener of listeners) listener();
}
