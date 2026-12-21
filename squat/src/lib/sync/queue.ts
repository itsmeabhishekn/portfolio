import type { NewOp, PendingOp } from "@/lib/sync/ops";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface SyncState {
  /** Writes waiting for the server. */
  pending: number;
  /** Writes the server refused for good since the lifter last looked. */
  rejected: number;
  lastRejection: string | null;
  flushing: boolean;
  /**
   * Why the last attempt stopped with writes still waiting, or null while
   * sync is working. A write sent at once never sets it, so nothing flashes on
   * screen when the connection is fine.
   */
  stalled: SyncStall | null;
}

export type SyncStall = "offline" | "signin" | "server";

/** How a failed send should be treated. */
type Failure = "offline" | "auth" | "retry" | "reject" | "done";

/** A server that keeps failing a write gets this long before it is given up. */
export const MAX_RETRY_MS = 60 * 60 * 1000;

function classify(error: unknown): Failure {
  const status =
    typeof error === "object" && error !== null && "status" in error
      ? Number((error as { status: unknown }).status)
      : NaN;
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code: unknown }).code
      : undefined;
  if (code === "network" || status === 0) {
    return "offline";
  }
  if (code === "invalid_response" && status < 400) {
    // The server accepted the write; only its answer could not be read.
    return "done";
  }
  if (status === 401) {
    return "auth";
  }
  if (status === 408 || status === 429 || status >= 500) {
    return "retry";
  }
  if (status >= 400) {
    // The server understood and said no (session already finished, set gone).
    // Retrying cannot help, and one dead write must not block the rest.
    return "reject";
  }
  return "retry";
}

/** A queued op, with when the server started failing it (if it is). */
type QueuedOp = PendingOp & { failingSince?: number };

function isOp(value: unknown): value is QueuedOp {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const op = value as Record<string, unknown>;
  return (
    typeof op.id === "string" &&
    typeof op.sessionId === "string" &&
    (op.kind === "complete" ||
      op.kind === "sessionNote" ||
      (op.kind === "liftNote" && typeof op.sessionExerciseId === "string") ||
      (op.kind === "removeSet" && typeof op.setId === "string") ||
      (op.kind === "set" &&
        typeof op.setId === "string" &&
        typeof op.patch === "object"))
  );
}

/**
 * Runs `work` while no other tab is syncing. Resolves without running it when
 * one is: that tab reads the shared queue and sends these writes too.
 */
export type SyncLock = (work: () => Promise<void>) => Promise<void>;

export interface SyncQueue {
  enqueue(op: NewOp): PendingOp;
  flush(): Promise<void>;
  pendingFor(sessionId: string): readonly PendingOp[];
  /** Forgets the unsent writes of a workout that no longer exists. */
  dropFor(sessionId: string): void;
  /**
   * Whose writes these are. Each account has its own queue on the device, so
   * one lifter's unsent sets are never sent as another's.
   */
  setOwner(userId: string | null): void;
  /** Rereads the stored queue (another tab changed it). */
  reload(): void;
  dismissRejected(): void;
  getState(): SyncState;
  subscribe(listener: () => void): () => void;
}

export function createSyncQueue({
  storage,
  storageKey = "squat.sync-queue",
  send,
  newId = () => crypto.randomUUID(),
  now = () => Date.now(),
  lock,
}: {
  storage: KeyValueStorage;
  storageKey?: string;
  send: (op: PendingOp) => Promise<void>;
  newId?: () => string;
  now?: () => number;
  lock?: SyncLock;
}): SyncQueue {
  const listeners = new Set<() => void>();
  let owner: string | null = null;
  const key = () => (owner === null ? storageKey : `${storageKey}.${owner}`);

  let ops: QueuedOp[] = read(key()) ?? [];
  let state: SyncState = {
    pending: ops.length,
    rejected: 0,
    lastRejection: null,
    flushing: false,
    stalled: null,
  };
  let running: Promise<void> | null = null;

  /** The stored queue, or null if storage cannot be read. */
  function read(from: string): QueuedOp[] | null {
    try {
      const raw = storage.getItem(from);
      const parsed: unknown = raw === null ? [] : JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isOp) : [];
    } catch {
      // Unreadable JSON is dropped; blocked storage keeps what is in memory.
      return rawItem(from) === null ? null : [];
    }
  }

  function rawItem(from: string): string | null {
    try {
      return storage.getItem(from);
    } catch {
      return null;
    }
  }

  /**
   * Storage is the shared copy (other tabs write it too), so every change
   * starts from what is stored. Memory is the fallback when storage is blocked.
   */
  function update(change: (current: QueuedOp[]) => QueuedOp[]): void {
    ops = change(read(key()) ?? ops);
    try {
      storage.setItem(key(), JSON.stringify(ops));
    } catch {
      // Storage full or blocked: the queue still works until the page closes.
    }
  }

  function publish(next: Partial<SyncState>): void {
    state = { ...state, pending: ops.length, ...next };
    if (state.pending === 0) {
      state = { ...state, stalled: null };
    }
    for (const listener of listeners) {
      listener();
    }
  }

  function reject(op: QueuedOp, caught: unknown): void {
    update((current) => current.filter((item) => item.id !== op.id));
    publish({
      rejected: state.rejected + 1,
      lastRejection:
        caught instanceof Error ? caught.message : "A change was refused.",
    });
  }

  async function drain(): Promise<void> {
    for (;;) {
      ops = read(key()) ?? ops;
      const head = ops[0];
      if (head === undefined) {
        publish({ stalled: null });
        return;
      }
      try {
        const { failingSince: _, ...op } = head;
        await send(op as PendingOp);
      } catch (caught: unknown) {
        const failure = classify(caught);
        if (failure === "offline") {
          publish({ stalled: "offline" });
          return;
        }
        if (failure === "auth") {
          publish({ stalled: "signin" });
          return;
        }
        if (failure === "retry") {
          const since = head.failingSince ?? now();
          if (now() - since < MAX_RETRY_MS) {
            update((current) =>
              current.map((item) =>
                item.id === head.id ? { ...item, failingSince: since } : item,
              ),
            );
            publish({ stalled: "server" });
            return;
          }
          // Failing for an hour: give it up so the writes behind it can go.
          reject(head, caught);
          continue;
        }
        if (failure === "reject") {
          reject(head, caught);
          continue;
        }
        // "done": the server has it.
      }
      update((current) => current.filter((item) => item.id !== head.id));
      publish({ stalled: null });
    }
  }

  async function run(): Promise<void> {
    publish({ flushing: true });
    try {
      await (lock ? lock(drain) : drain());
    } finally {
      publish({ flushing: false });
    }
  }

  return {
    enqueue(input) {
      const op = { ...input, id: input.id ?? newId() } as PendingOp;
      update((current) => [...current, op]);
      publish({});
      return op;
    },
    flush() {
      // Cleared from a .finally, never from inside run(): with nothing queued,
      // run() finishes before it returns, and clearing there would leave a
      // settled promise in place that every later flush would wait on forever.
      if (running === null) {
        running = run().finally(() => {
          running = null;
        });
      }
      return running;
    },
    pendingFor(sessionId) {
      return ops.filter((op) => op.sessionId === sessionId);
    },
    dropFor(sessionId) {
      update((current) => current.filter((op) => op.sessionId !== sessionId));
      publish({});
    },
    setOwner(userId) {
      if (userId === owner) {
        return;
      }
      owner = userId;
      if (userId !== null) {
        // Writes saved before anyone was confirmed (or by an older version of
        // the app) belong to the first account that signs in.
        const unowned = read(storageKey) ?? [];
        if (unowned.length > 0) {
          update((current) => [
            ...current,
            ...unowned.filter((op) => !current.some((item) => item.id === op.id)),
          ]);
          try {
            storage.removeItem?.(storageKey);
          } catch {
            // Left behind; merged again (without duplicates) next time.
          }
        }
      }
      ops = read(key()) ?? [];
      publish({ stalled: null, rejected: 0, lastRejection: null });
    },
    reload() {
      ops = read(key()) ?? ops;
      publish({});
    },
    dismissRejected() {
      publish({ rejected: 0, lastRejection: null });
    },
    getState() {
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
