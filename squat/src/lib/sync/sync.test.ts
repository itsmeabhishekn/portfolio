import { describe, expect, it } from "vitest";
import { createLeaseLock } from "@/lib/sync/lease";
import { applyOp, overlay, type SetPatch } from "@/lib/sync/ops";
import { createSyncQueue, MAX_RETRY_MS, type KeyValueStorage } from "@/lib/sync/queue";
import { loadSnapshot, saveSnapshot } from "@/lib/sync/snapshot";
import type { SessionDetail } from "@/services/api/map";

function memory(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

function session(): SessionDetail {
  const set = (id: string, n: number) => ({
    id,
    sessionExerciseId: "se1",
    setNumber: n,
    weightKg: null,
    reps: null,
    rpe: null,
    completed: false,
    completedAt: null,
  });
  return {
    session: {
      id: "s1",
      userId: "",
      workoutId: "w1",
      name: "Push",
      status: "in_progress",
      startedAt: "2026-12-21T10:00:00.000Z",
      completedAt: null,
      durationMinutes: null,
      canResume: false,
      notes: null,
    },
    blocks: [{ sets: [set("a", 1), set("b", 2)] }] as never,
  };
}

const logPatch: SetPatch = {
  weightKg: 80,
  reps: 8,
  rpe: 8,
  completed: true,
  completedAt: "2026-12-21T10:05:00.000Z",
};
const logA = {
  kind: "set" as const,
  sessionId: "s1",
  setId: "a",
  patch: logPatch,
};

describe("applyOp", () => {
  it("logs a set without touching the others", () => {
    const next = applyOp(session(), { id: "1", ...logA });
    const [a, b] = next.blocks[0]?.sets ?? [];
    expect(a).toMatchObject({ weightKg: 80, reps: 8, rpe: 8, completed: true, completedAt: "2026-12-21T10:05:00.000Z" });
    expect(b?.completed).toBe(false);
  });

  it("is idempotent", () => {
    const op = { id: "1", ...logA };
    expect(applyOp(applyOp(session(), op), op)).toEqual(applyOp(session(), op));
  });

  it("reopening a set clears its completion time but keeps the numbers", () => {
    const logged = applyOp(session(), { id: "1", ...logA });
    const reopened = applyOp(logged, { id: "2", kind: "set", sessionId: "s1", setId: "a", patch: { completed: false } });
    expect(reopened.blocks[0]?.sets[0]).toMatchObject({ completed: false, completedAt: null, weightKg: 80, reps: 8 });
  });

  it("ignores ops for another session", () => {
    const detail = session();
    expect(applyOp(detail, { id: "1", ...logA, sessionId: "other" })).toBe(detail);
  });

  it("completing marks the session finished at the device time", () => {
    const next = applyOp(session(), { id: "1", kind: "complete", sessionId: "s1", completedAt: "2026-12-21T11:00:00.000Z" });
    expect(next.session).toMatchObject({ status: "completed", completedAt: "2026-12-21T11:00:00.000Z", canResume: false });
  });

  it("sets a set's type", () => {
    const next = applyOp(session(), { id: "1", kind: "set", sessionId: "s1", setId: "b", patch: { type: "warmup" } });
    expect(next.blocks[0]?.sets[1]?.type).toBe("warmup");
  });

  it("writes lift and workout notes, trimmed, and clears empty ones", () => {
    const base = session();
    (base.blocks[0] as unknown as { item: { id: string } }).item = { id: "se1" };
    const lift = applyOp(base, { id: "1", kind: "liftNote", sessionId: "s1", sessionExerciseId: "se1", note: "  belt  " });
    expect(lift.blocks[0]?.note).toBe("belt");
    const workout = applyOp(lift, { id: "2", kind: "sessionNote", sessionId: "s1", note: "Felt strong" });
    expect(workout.session.notes).toBe("Felt strong");
    expect(applyOp(workout, { id: "3", kind: "sessionNote", sessionId: "s1", note: "   " }).session.notes).toBeNull();
  });

  it("keeps note ops across a restart", () => {
    const storage = memory();
    const queue = createSyncQueue({ storage, send: async () => { throw Object.assign(new Error("x"), { code: "network", status: 0 }); } });
    queue.enqueue({ kind: "liftNote", sessionId: "s1", sessionExerciseId: "se1", note: "belt" });
    queue.enqueue({ kind: "sessionNote", sessionId: "s1", note: "ok" });
    expect(createSyncQueue({ storage, send: async () => undefined }).getState().pending).toBe(2);
  });

  it("removes a warm-up set, and again is a no-op", () => {
    const op = { id: "r", kind: "removeSet" as const, sessionId: "s1", setId: "a" };
    const once = applyOp(session(), op);
    expect(once.blocks[0]!.sets.map((set) => set.id)).toEqual(["b"]);
    expect(applyOp(once, op)).toEqual(once);
  });

  it("overlay applies ops in order", () => {
    const next = overlay(session(), [
      { id: "1", ...logA },
      { id: "2", kind: "set", sessionId: "s1", setId: "a", patch: { weightKg: 82.5 } },
    ]);
    expect(next.blocks[0]?.sets[0]?.weightKg).toBe(82.5);
  });
});

describe("sync queue", () => {
  const offline = Object.assign(new Error("offline"), { code: "network", status: 0 });
  const refused = Object.assign(new Error("not in progress"), { code: "conflict", status: 409 });

  it("sends in order and empties", async () => {
    const sent: string[] = [];
    const queue = createSyncQueue({ storage: memory(), send: async (op) => void sent.push(op.id), newId: () => "x" });
    queue.enqueue({ ...logA, id: "1" });
    queue.enqueue({ ...logA, id: "2" });
    await queue.flush();
    expect(sent).toEqual(["1", "2"]);
    expect(queue.getState().pending).toBe(0);
  });

  it("keeps everything when offline and retries later in the same order", async () => {
    const sent: string[] = [];
    let online = false;
    const queue = createSyncQueue({
      storage: memory(),
      send: async (op) => {
        if (!online) throw offline;
        sent.push(op.id);
      },
    });
    queue.enqueue({ ...logA, id: "1" });
    queue.enqueue({ ...logA, id: "2" });
    await queue.flush();
    expect(queue.getState().pending).toBe(2);
    expect(sent).toEqual([]);
    online = true;
    await queue.flush();
    expect(sent).toEqual(["1", "2"]);
  });

  it("survives a restart", async () => {
    const storage = memory();
    const first = createSyncQueue({ storage, send: async () => { throw offline; } });
    first.enqueue({ ...logA, id: "1" });
    await first.flush();
    const sent: string[] = [];
    const second = createSyncQueue({ storage, send: async (op) => void sent.push(op.id) });
    expect(second.getState().pending).toBe(1);
    await second.flush();
    expect(sent).toEqual(["1"]);
  });

  it("drops a refused write without blocking the ones behind it", async () => {
    const sent: string[] = [];
    const queue = createSyncQueue({
      storage: memory(),
      send: async (op) => {
        if (op.id === "1") throw refused;
        sent.push(op.id);
      },
    });
    queue.enqueue({ ...logA, id: "1" });
    queue.enqueue({ ...logA, id: "2" });
    await queue.flush();
    expect(sent).toEqual(["2"]);
    expect(queue.getState()).toMatchObject({ pending: 0, rejected: 1, lastRejection: "not in progress" });
    queue.dismissRejected();
    expect(queue.getState().rejected).toBe(0);
  });

  it("retries server errors instead of dropping the write", async () => {
    const queue = createSyncQueue({ storage: memory(), send: async () => { throw Object.assign(new Error("boom"), { status: 503 }); } });
    queue.enqueue({ ...logA, id: "1" });
    await queue.flush();
    expect(queue.getState()).toMatchObject({ pending: 1, rejected: 0 });
  });

  it("stops on 401 and keeps the write", async () => {
    const queue = createSyncQueue({ storage: memory(), send: async () => { throw Object.assign(new Error("no"), { status: 401 }); } });
    queue.enqueue({ ...logA, id: "1" });
    await queue.flush();
    expect(queue.getState().pending).toBe(1);
  });

  it("still sends after a flush with nothing queued (app start)", async () => {
    const sent: string[] = [];
    const queue = createSyncQueue({ storage: memory(), send: async (op) => void sent.push(op.id) });
    await queue.flush();
    queue.enqueue({ ...logA, id: "1" });
    await queue.flush();
    queue.enqueue({ ...logA, id: "2" });
    await queue.flush();
    expect(sent).toEqual(["1", "2"]);
    expect(queue.getState()).toMatchObject({ pending: 0, flushing: false });
  });

  it("picks up writes queued while a flush is running", async () => {
    const sent: string[] = [];
    let release: () => void = () => undefined;
    const queue = createSyncQueue({
      storage: memory(),
      send: async (op) => {
        if (op.id === "1") await new Promise<void>((resolve) => (release = resolve));
        sent.push(op.id);
      },
    });
    queue.enqueue({ ...logA, id: "1" });
    const first = queue.flush();
    queue.enqueue({ ...logA, id: "2" });
    void queue.flush();
    release();
    await first;
    await queue.flush();
    expect(sent).toEqual(["1", "2"]);
  });

  it("shares one flush between concurrent callers", async () => {
    let calls = 0;
    const queue = createSyncQueue({ storage: memory(), send: async () => void (calls += 1) });
    queue.enqueue({ ...logA, id: "1" });
    await Promise.all([queue.flush(), queue.flush()]);
    expect(calls).toBe(1);
  });

  it("lists pending ops per session", () => {
    const queue = createSyncQueue({ storage: memory(), send: async () => undefined });
    queue.enqueue({ ...logA, id: "1" });
    queue.enqueue({ ...logA, id: "2", sessionId: "other" });
    expect(queue.pendingFor("s1").map((op) => op.id)).toEqual(["1"]);
  });

  it("shows nothing while sync works, and says why when it stops", async () => {
    let online = true;
    const queue = createSyncQueue({
      storage: memory(),
      send: async () => {
        if (!online) throw offline;
      },
    });
    queue.enqueue({ ...logA, id: "1" });
    await queue.flush();
    expect(queue.getState()).toMatchObject({ pending: 0, stalled: null });
    online = false;
    queue.enqueue({ ...logA, id: "2" });
    expect(queue.getState().stalled).toBeNull();
    await queue.flush();
    expect(queue.getState()).toMatchObject({ pending: 1, stalled: "offline" });
    online = true;
    await queue.flush();
    expect(queue.getState()).toMatchObject({ pending: 0, stalled: null });
  });

  it("counts a write as done when the server accepted it but its answer was unreadable", async () => {
    let calls = 0;
    const queue = createSyncQueue({
      storage: memory(),
      send: async () => {
        calls += 1;
        throw Object.assign(new Error("odd"), { code: "invalid_response", status: 200 });
      },
    });
    queue.enqueue({ ...logA, id: "1" });
    queue.enqueue({ ...logA, id: "2" });
    await queue.flush();
    expect(calls).toBe(2);
    expect(queue.getState()).toMatchObject({ pending: 0, rejected: 0 });
  });

  it("gives up on a write the server keeps failing for an hour, then sends the rest", async () => {
    let clock = 0;
    const sent: string[] = [];
    const queue = createSyncQueue({
      storage: memory(),
      now: () => clock,
      send: async (op) => {
        if (op.id === "1") throw Object.assign(new Error("boom"), { status: 500 });
        sent.push(op.id);
      },
    });
    queue.enqueue({ ...logA, id: "1" });
    queue.enqueue({ ...logA, id: "2" });
    await queue.flush();
    expect(queue.getState()).toMatchObject({ pending: 2, stalled: "server" });
    clock = MAX_RETRY_MS - 1;
    await queue.flush();
    expect(queue.getState().pending).toBe(2);
    clock = MAX_RETRY_MS + 1;
    await queue.flush();
    expect(sent).toEqual(["2"]);
    expect(queue.getState()).toMatchObject({ pending: 0, rejected: 1 });
  });

  it("shares one stored queue between tabs", async () => {
    const storage = memory();
    const sent: string[] = [];
    const tabA = createSyncQueue({ storage, send: async () => { throw offline; } });
    const tabB = createSyncQueue({ storage, send: async (op) => void sent.push(op.id) });
    tabA.enqueue({ ...logA, id: "1" });
    tabB.enqueue({ ...logA, id: "2" });
    tabA.enqueue({ ...logA, id: "3" });
    await tabB.flush();
    expect(sent).toEqual(["1", "2", "3"]);
    tabA.reload();
    expect(tabA.getState().pending).toBe(0);
  });

  it("keeps each account's writes apart and hands unowned ones to the first account", async () => {
    const storage = memory();
    const sent: string[] = [];
    const queue = createSyncQueue({ storage, send: async () => { throw offline; } });
    queue.enqueue({ ...logA, id: "early" });
    queue.setOwner("alice");
    queue.enqueue({ ...logA, id: "a1" });
    expect(queue.pendingFor("s1").map((op) => op.id)).toEqual(["early", "a1"]);
    queue.setOwner("bob");
    expect(queue.getState().pending).toBe(0);
    queue.setOwner("alice");
    const later = createSyncQueue({ storage, send: async (op) => void sent.push(op.id) });
    later.setOwner("alice");
    await later.flush();
    expect(sent).toEqual(["early", "a1"]);
  });

  it("drops a discarded workout's writes", () => {
    const queue = createSyncQueue({ storage: memory(), send: async () => undefined });
    queue.enqueue({ ...logA, id: "1" });
    queue.enqueue({ ...logA, id: "2", sessionId: "other" });
    queue.dropFor("s1");
    expect(queue.getState().pending).toBe(1);
    expect(queue.pendingFor("other")).toHaveLength(1);
  });

  it("leaves the work to another tab that is already sending", async () => {
    let calls = 0;
    const queue = createSyncQueue({
      storage: memory(),
      lock: async () => undefined,
      send: async () => void (calls += 1),
    });
    queue.enqueue({ ...logA, id: "1" });
    await queue.flush();
    expect(calls).toBe(0);
    expect(queue.getState()).toMatchObject({ pending: 1, stalled: null });
  });

  it("ignores corrupt stored data", () => {
    const storage = memory();
    storage.setItem("squat.sync-queue", "{not json");
    expect(createSyncQueue({ storage, send: async () => undefined }).getState().pending).toBe(0);
  });
});

describe("snapshot", () => {
  it("round-trips an open session and ignores finished ones", () => {
    const storage = memory();
    saveSnapshot(session(), storage);
    expect(loadSnapshot("s1", storage)?.session.name).toBe("Push");
    const done = session();
    done.session.id = "s2";
    done.session.status = "completed";
    saveSnapshot(done, storage);
    expect(loadSnapshot("s2", storage)).toBeNull();
  });
});

describe("lease lock", () => {
  it("lets one tab send, and hands over once a frozen tab's lease runs out", async () => {
    const storage = memory();
    let clock = 0;
    const tabA = createLeaseLock({ storage, tabId: "a", now: () => clock, ttlMs: 15_000 });
    const tabB = createLeaseLock({ storage, tabId: "b", now: () => clock, ttlMs: 15_000 });

    let release: () => void = () => undefined;
    const busy = tabA(() => new Promise<void>((resolve) => (release = resolve)));
    let ranB = false;
    await tabB(async () => void (ranB = true));
    expect(ranB).toBe(false);

    // Tab A froze: it stops renewing, and the lease runs out.
    clock = 16_000;
    await tabB(async () => void (ranB = true));
    expect(ranB).toBe(true);
    release();
    await busy;
  });

  it("frees the lease when the work is done", async () => {
    const storage = memory();
    const tabA = createLeaseLock({ storage, tabId: "a" });
    const tabB = createLeaseLock({ storage, tabId: "b" });
    await tabA(async () => undefined);
    let ranB = false;
    await tabB(async () => void (ranB = true));
    expect(ranB).toBe(true);
  });
});
