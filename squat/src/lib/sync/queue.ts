import type { NewOp, PendingOp } from "@/lib/sync/ops";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SyncState {
  /** Writes waiting for the server. */
  pending: number;
  /** Writes the server refused for good since the lifter last looked. */
  rejected: number;
  lastRejection: string | null;
  flushing: boolean;
}

/** How a failed send should be treated. */
type Failure = "offline" | "auth" | "retry" | "reject";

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

function isOp(value: unknown): value is PendingOp {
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
      (op.kind === "set" &&
        typeof op.setId === "string" &&
        typeof op.patch === "object"))
  );
}

export interface SyncQueue {
  enqueue(op: NewOp): PendingOp;
  flush(): Promise<void>;
  pendingFor(sessionId: string): readonly PendingOp[];
  dismissRejected(): void;
  getState(): SyncState;
  subscribe(listener: () => void): () => void;
}

export function createSyncQueue({
  storage,
  storageKey = "squat.sync-queue",
  send,
  newId = () => crypto.randomUUID(),
}: {
  storage: KeyValueStorage;
  storageKey?: string;
  send: (op: PendingOp) => Promise<void>;
  newId?: () => string;
}): SyncQueue {
  const listeners = new Set<() => void>();
  let ops: PendingOp[] = load();
  let state: SyncState = {
    pending: ops.length,
    rejected: 0,
    lastRejection: null,
    flushing: false,
  };
  let running: Promise<void> | null = null;

  function load(): PendingOp[] {
    try {
      const raw = storage.getItem(storageKey);
      const parsed: unknown = raw === null ? [] : JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isOp) : [];
    } catch {
      return [];
    }
  }

  function persist(): void {
    try {
      storage.setItem(storageKey, JSON.stringify(ops));
    } catch {
      // Storage full or blocked: the queue still works until the page closes.
    }
  }

  function publish(next: Partial<SyncState>): void {
    state = { ...state, pending: ops.length, ...next };
    for (const listener of listeners) {
      listener();
    }
  }

  async function run(): Promise<void> {
    publish({ flushing: true });
    try {
      while (ops.length > 0) {
        const head = ops[0];
        if (head === undefined) {
          break;
        }
        try {
          await send(head);
        } catch (caught: unknown) {
          const failure = classify(caught);
          if (failure !== "reject") {
            return;
          }
          ops = ops.slice(1);
          persist();
          publish({
            rejected: state.rejected + 1,
            lastRejection:
              caught instanceof Error ? caught.message : "A change was refused.",
          });
          continue;
        }
        ops = ops.slice(1);
        persist();
        publish({});
      }
    } finally {
      publish({ flushing: false });
    }
  }

  return {
    enqueue(input) {
      const op = { ...input, id: input.id ?? newId() } as PendingOp;
      ops = [...ops, op];
      persist();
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
