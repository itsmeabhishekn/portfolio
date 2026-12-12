/**
 * Small choices remembered in localStorage: the last dashboard view (Habits or
 * Tasks) and how task lists are sorted.
 * Store contract for useSyncExternalStore:
 *   const view = useSyncExternalStore(subscribeView, readView, () => "habits");
 * The server snapshot is the fallback, so the static prerender never differs.
 */
export type DashboardView = "habits" | "tasks";
export type TaskSort = "manual" | "smart";

/** A two-way choice: `fallback` unless storage holds `other`. */
function createPref<T extends string>(key: string, fallback: T, other: T) {
  const listeners = new Set<() => void>();

  /** In-memory copy, so switching still works when storage is blocked. */
  let current: T | null = null;

  function read(): T {
    if (current === null) {
      try {
        current = localStorage.getItem(key) === other ? other : fallback;
      } catch {
        current = fallback; // storage blocked (private mode, policy)
      }
    }
    return current;
  }

  function subscribe(onChange: () => void): () => void {
    listeners.add(onChange);
    // Another tab switched: re-read storage.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key) return;
      current = null;
      onChange();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onStorage);
    };
  }

  function save(value: T): void {
    current = value;
    try {
      localStorage.setItem(key, value);
    } catch {
      // Not remembered across visits; the in-memory switch still works.
    }
    for (const listener of listeners) listener();
  }

  return { read, subscribe, save };
}

const viewPref = createPref<DashboardView>("htracker:view", "habits", "tasks");
export const readView = viewPref.read;
export const subscribeView = viewPref.subscribe;
export const saveView = viewPref.save;

const sortPref = createPref<TaskSort>("htracker:task-sort", "manual", "smart");
export const readTaskSort = sortPref.read;
export const subscribeTaskSort = sortPref.subscribe;
export const saveTaskSort = sortPref.save;
