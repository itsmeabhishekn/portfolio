import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { LoadError } from "@/components/feedback/LoadError";
import { Skeleton } from "@/components/feedback/Spinner";
import { Button } from "@/components/ui";
import { paths } from "@/config/paths";
import { UpcomingSwitcher } from "@/features/dashboard/UpcomingSwitcher";
import { AddLiftsSheet } from "@/features/workouts/AddLiftsSheet";
import { LoggedLifts } from "@/features/workouts/LoggedLifts";
import { ReplaceLiftSheet } from "@/features/workouts/ReplaceLiftSheet";
import { ResumeWorkoutButton } from "@/features/workouts/ResumeWorkoutButton";
import { primeRestAlert } from "@/features/workouts/restAlert";
import { RestTimer } from "@/features/workouts/RestTimer";
import { NoteField } from "@/features/workouts/NoteField";
import { SetRow } from "@/features/workouts/SetRow";
import {
  canCompleteSet,
  draftForSet,
  setLabels,
  type SetDraft,
} from "@/features/workouts/setDraft";
import { useRestTimer } from "@/features/workouts/useRestTimer";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { useAuth } from "@/hooks/useAuth";
import { BackBar } from "@/components/navigation/BackBar";
import { useToast } from "@/hooks/useToast";
import { cx } from "@/lib/cx";
import {
  formatDate,
  formatDuration,
  formatKg,
  formatPreviousSets,
} from "@/lib/format";
import {
  applyOp,
  loadSnapshot,
  overlay,
  pruneSnapshots,
  removeSnapshot,
  saveSnapshot,
  syncQueue,
  useSyncState,
  type SetPatch,
} from "@/lib/sync";
import { useWeightUnit } from "@/lib/units";
import { formatMuscleGroup } from "@/lib/workoutMeta";
import { api } from "@/services/api";
import { ApiError, loadFailureCopy } from "@/services/api/client";
import type { SessionBlock, SessionDetail } from "@/services/api/map";
import type { Exercise, PerformedSet } from "@/types/domain";
import styles from "./active.module.css";

interface Cursor {
  exerciseIndex: number;
  setIndex: number;
}

function firstIncomplete(blocks: readonly SessionBlock[]): Cursor | null {
  for (let exerciseIndex = 0; exerciseIndex < blocks.length; exerciseIndex += 1) {
    const block = blocks[exerciseIndex];
    if (!block || block.skipped) {
      continue;
    }
    const sets = block.sets;
    for (let setIndex = 0; setIndex < sets.length; setIndex += 1) {
      if (!sets[setIndex]?.completed) {
        return { exerciseIndex, setIndex };
      }
    }
  }
  return null;
}

function nextActive(
  blocks: readonly SessionBlock[],
  fromIndex: number,
): SessionBlock | undefined {
  return blocks.slice(fromIndex + 1).find((block) => !block.skipped);
}

function remainingSets(blocks: readonly SessionBlock[]): PerformedSet[] {
  return blocks
    .filter((block) => !block.skipped)
    .flatMap((block) => [...block.sets]);
}

const OFFLINE_MESSAGE = "You're offline. This needs a connection.";

/** Online-only actions say so plainly instead of a generic failure. */
function messageFor(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) {
    return caught.code === "network" ? OFFLINE_MESSAGE : caught.message;
  }
  return fallback;
}

/**
 * The session from the server, or the copy kept on this device when there is no
 * signal. Unsynced writes are sent first so the server copy includes them.
 */
async function fetchSession(sessionId: string): Promise<SessionDetail> {
  if (syncQueue.pendingFor(sessionId).length > 0) {
    await syncQueue.flush();
  }
  try {
    return await api.sessions.getSessionDetail(sessionId);
  } catch (caught: unknown) {
    if (caught instanceof ApiError && caught.code === "network") {
      const saved = loadSnapshot(sessionId);
      if (saved) {
        return saved;
      }
    }
    throw caught;
  }
}

function elapsedMinutes(detail: SessionDetail): number | null {
  if (!detail.session.completedAt) {
    return null;
  }
  const ms =
    Date.parse(detail.session.completedAt) -
    Date.parse(detail.session.startedAt);
  if (!Number.isFinite(ms) || ms < 0) {
    return null;
  }
  return Math.max(1, Math.round(ms / 60_000));
}

export function ActiveWorkoutPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const timer = useRestTimer(sessionId ?? null);
  const { data, error, loading, reload } = useAsyncValue(() => {
    if (!sessionId) {
      return Promise.reject(new Error("Missing session."));
    }
    return fetchSession(sessionId);
  }, sessionId ?? "missing-session");
  const { user } = useAuth();
  const unit = useWeightUnit();
  // The read-only demo cannot write, so it keeps the direct request that tells
  // the lifter so. Everyone else logs locally and syncs in the background.
  const direct = user?.readOnly === true;
  const sync = useSyncState();

  const [local, setLocal] = useState<SessionDetail | null>(null);
  const [draft, setDraft] = useState<SetDraft>({
    weightKg: null,
    reps: null,
    rpe: null,
    type: "working",
  });
  const [draftSetId, setDraftSetId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"set" | "workout" | "lift" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [catalog, setCatalog] = useState<readonly Exercise[] | null>(null);

  /** Server state with the lifter's unsynced writes laid over it. */
  const adopt = useCallback((detail: SessionDetail) => {
    setLocal(overlay(detail, syncQueue.pendingFor(detail.session.id)));
  }, []);

  // A fresh server copy (first load, retry) replaces the local one.
  const [adoptedData, setAdoptedData] = useState<SessionDetail | null>(null);
  if (data && data !== adoptedData) {
    setAdoptedData(data);
    adopt(data);
  }

  const live =
    local && sessionId && local.session.id === sessionId
      ? local
      : data
        ? overlay(data, syncQueue.pendingFor(data.session.id))
        : null;

  // Keep the device copy current so the workout reopens with no signal.
  useEffect(() => {
    if (!live) {
      return;
    }
    if (live.session.status === "in_progress") {
      saveSnapshot(live);
      pruneSnapshots(live.session.id);
    } else {
      removeSnapshot(live.session.id);
    }
  }, [live]);

  // Once a finish or a removed set has synced (or a write was refused), take
  // the server's word for the session: it knows if the workout can be resumed,
  // and what it kept. Sets and notes need no reload: the screen already shows
  // what the server stored.
  const pendingOps = sessionId ? syncQueue.pendingFor(sessionId) : [];
  const pendingHere = pendingOps.length;
  const reshapes = pendingOps.some(
    (op) => op.kind === "complete" || op.kind === "removeSet",
  );
  const hadPending = useRef(false);
  const seenRejected = useRef(0);
  useEffect(() => {
    if (!sessionId) {
      return;
    }
    const refused = sync.rejected > seenRejected.current;
    seenRejected.current = sync.rejected;
    if (pendingHere > 0) {
      hadPending.current ||= reshapes;
      return;
    }
    if (!hadPending.current && !refused) {
      return;
    }
    hadPending.current = false;
    let cancelled = false;
    void api.sessions
      .getSessionDetail(sessionId)
      .then((detail) => {
        if (!cancelled) {
          adopt(detail);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pendingHere, reshapes, sync.rejected, sessionId, adopt]);
  const inProgress = live?.session.status === "in_progress";
  const cursor = useMemo(
    () => (live && inProgress ? firstIncomplete(live.blocks) : null),
    [inProgress, live],
  );
  const currentBlock =
    cursor && live ? live.blocks[cursor.exerciseIndex] : undefined;
  const currentSet =
    cursor && currentBlock ? currentBlock.sets[cursor.setIndex] : undefined;
  const activeDraft =
    currentSet && draftSetId === currentSet.id
      ? draft
      : currentSet && currentBlock
        ? draftForSet(
            currentSet,
            currentBlock.sets,
            currentBlock.prescription,
            currentBlock.previous,
            unit,
          )
        : draft;

  const updateDraft = (next: SetDraft) => {
    if (!currentSet) {
      return;
    }
    setDraftSetId(currentSet.id);
    setDraft(next);
  };

  /** Applies a set edit on screen at once and queues it for the server. */
  const logLocally = (target: SessionDetail, setId: string, patch: SetPatch) => {
    const op = syncQueue.enqueue({
      kind: "set",
      sessionId: target.session.id,
      setId,
      patch,
    });
    const next = applyOp(target, op);
    setLocal(next);
    void syncQueue.flush();
    return next;
  };

  /** Notes are queued like sets, so they can be written with no signal. */
  const saveLiftNote = (block: SessionBlock, note: string | null) => {
    if (!sessionId || !live || direct) {
      return;
    }
    const op = syncQueue.enqueue({
      kind: "liftNote",
      sessionId,
      sessionExerciseId: block.item.id,
      note,
    });
    setLocal(applyOp(live, op));
    void syncQueue.flush();
  };

  const saveSessionNote = (note: string | null) => {
    if (!sessionId || !live || direct) {
      return;
    }
    const op = syncQueue.enqueue({ kind: "sessionNote", sessionId, note });
    setLocal(applyOp(live, op));
    void syncQueue.flush();
  };

  const completeCurrentSet = async () => {
    if (!sessionId || !live || !currentSet || !currentBlock || busy) {
      return;
    }
    if (!canCompleteSet(activeDraft) || !inProgress) {
      return;
    }

    // Runs inside the tap, which is what lets the end-of-rest beep play later.
    primeRestAlert();
    setSaveError(null);

    const patch: SetPatch = {
      weightKg: activeDraft.weightKg ?? undefined,
      reps: activeDraft.reps ?? undefined,
      // RPE means nothing on a warm-up.
      rpe: activeDraft.type === "warmup" ? null : activeDraft.rpe,
      type: activeDraft.type,
      completed: true,
      completedAt: new Date().toISOString(),
    };

    let next: SessionDetail;
    if (direct) {
      setBusy("set");
      try {
        next = await api.sessions.updateSet(sessionId, currentSet.id, patch);
        adopt(next);
      } catch (caught: unknown) {
        const message = messageFor(
          caught,
          "We couldn't save that set. Try again.",
        );
        setSaveError(message);
        pushToast(message, "error");
        return;
      } finally {
        setBusy(null);
      }
    } else {
      next = logLocally(live, currentSet.id, patch);
    }

    const moreWork = firstIncomplete(next.blocks) !== null;
    if (moreWork && currentBlock.prescription.restSeconds > 0) {
      timer.start(currentBlock.prescription.restSeconds);
    } else {
      timer.skip();
    }
  };

  const completeWorkout = async () => {
    if (!sessionId || !live || busy || !inProgress) {
      return;
    }
    setSaveError(null);

    if (direct) {
      setBusy("workout");
      try {
        adopt(await api.sessions.completeSession(sessionId));
        timer.skip();
      } catch (caught: unknown) {
        const message = messageFor(
          caught,
          "We couldn't complete that request. Try again.",
        );
        setSaveError(message);
        pushToast(message, "error");
      } finally {
        setBusy(null);
      }
      return;
    }

    // Finishing is queued behind the sets, so the server sees them first.
    const op = syncQueue.enqueue({
      kind: "complete",
      sessionId,
      completedAt: new Date().toISOString(),
    });
    setLocal(applyOp(live, op));
    timer.skip();
    void syncQueue.flush();
  };

  const patchLift = async (
    sessionExerciseId: string,
    input: { skipped?: boolean; exerciseId?: string },
  ) => {
    if (!sessionId || busy) {
      return;
    }
    setBusy("lift");
    setSaveError(null);
    try {
      // Sets logged a moment ago may still be on the device; the server needs
      // them first (a lift with logged sets cannot be swapped).
      await syncQueue.flush();
      const next = await api.sessions.updateSessionExercise(
        sessionId,
        sessionExerciseId,
        input,
      );
      adopt(next);
      setReplaceOpen(false);
      timer.skip();
    } catch (caught: unknown) {
      const message = messageFor(caught, "We couldn't update that lift. Try again.");
      setSaveError(message);
      pushToast(message, "error");
    } finally {
      setBusy(null);
    }
  };

  /** Adds or removes lifts and sets (warm-ups on any day). Online only. Rest keeps running. */
  const editSession = async (request: () => Promise<SessionDetail>) => {
    if (busy) {
      return;
    }
    setBusy("lift");
    setSaveError(null);
    try {
      await syncQueue.flush();
      adopt(await request());
      setAddOpen(false);
    } catch (caught: unknown) {
      const message = messageFor(
        caught,
        "We couldn't update this workout. Try again.",
      );
      setSaveError(message);
      pushToast(message, "error");
    } finally {
      setBusy(null);
    }
  };

  const discardWorkout = async () => {
    if (
      !sessionId ||
      busy ||
      !window.confirm("Discard this workout? Logged sets will not be saved.")
    ) {
      return;
    }
    setBusy("workout");
    try {
      // Sets still on the device go first, so none of them is left to fail
      // against a discarded workout (the discard deletes them anyway).
      await syncQueue.flush();
      await api.sessions.discardSession(sessionId);
      syncQueue.dropFor(sessionId);
      removeSnapshot(sessionId);
      timer.skip();
      navigate(paths.dashboard, { replace: true });
    } catch (caught: unknown) {
      pushToast(
        messageFor(caught, "We couldn't discard this workout. Try again."),
        "error",
      );
      setBusy(null);
    }
  };

  const reopenSet = async (set: PerformedSet) => {
    if (!sessionId || !live || busy || !inProgress) {
      return;
    }
    setSaveError(null);
    if (direct) {
      setBusy("set");
      try {
        adopt(
          await api.sessions.updateSet(sessionId, set.id, { completed: false }),
        );
        setDraftSetId(null);
      } catch (caught: unknown) {
        const message = messageFor(
          caught,
          "We couldn't reopen that set. Try again.",
        );
        setSaveError(message);
        pushToast(message, "error");
      } finally {
        setBusy(null);
      }
      return;
    }
    logLocally(live, set.id, { completed: false });
    // Start the reopened set from its logged numbers, not a stale draft.
    setDraftSetId(null);
  };

  /** Queued like a set, so a warm-up can be dropped with no signal. */
  const removeWarmup = (set: PerformedSet) => {
    if (!sessionId || !live || busy || !inProgress) {
      return;
    }
    if (direct) {
      void editSession(() => api.sessions.removeSet(sessionId, set.id));
      return;
    }
    const op = syncQueue.enqueue({ kind: "removeSet", sessionId, setId: set.id });
    setLocal(applyOp(live, op));
    setDraftSetId(null);
    void syncQueue.flush();
  };

  const skipLift = (block: SessionBlock) => {
    if (
      !window.confirm(
        `Skip ${block.exercise.name}? You can finish the workout without logging it.`,
      )
    ) {
      return;
    }
    void patchLift(block.item.id, { skipped: true });
  };

  const openCatalog = async (show: () => void) => {
    if (busy) {
      return;
    }
    setBusy("lift");
    try {
      const list = catalog ?? (await api.exercises.listExercises());
      setCatalog(list);
      show();
    } catch (caught: unknown) {
      pushToast(messageFor(caught, "Couldn't load the catalog."), "error");
    } finally {
      setBusy(null);
    }
  };

  if ((loading && !live) || !sessionId) {
    return (
      <div className={styles.skeleton} aria-busy="true">
        <Skeleton width="40%" height="1rem" />
        <Skeleton width="55%" height="2rem" />
        <Skeleton height="12rem" />
      </div>
    );
  }

  if ((error && !live) || !live) {
    const copy = loadFailureCopy(error);
    return <LoadError title={copy.title} body={copy.body} onRetry={reload} />;
  }

  const completedSets = remainingSets(live.blocks).filter(
    (set) => set.completed,
  ).length;
  const totalSets = remainingSets(live.blocks).length;
  const allLogged = cursor === null;
  const finished = live.session.status === "completed";
  const nextBlock = cursor
    ? nextActive(live.blocks, cursor.exerciseIndex)
    : undefined;
  const duration = elapsedMinutes(live);
  const workedBlocks = live.blocks.filter(
    (item) => item.skipped || item.sets.some((set) => set.completed),
  );

  if (finished || live.session.status === "abandoned") {
    // Matches History: every logged set counts, even on a lift skipped later.
    // Warm-ups are left out there, so here too.
    const logged = live.blocks
      .flatMap((item) => item.sets)
      .filter((set) => set.completed && set.type !== "warmup");
    const volume = logged.reduce(
      (sum, set) => sum + (set.weightKg ?? 0) * (set.reps ?? 0),
      0,
    );
    return (
      <div className={styles.page}>
        <BackBar />
        <section className={styles.summary}>
          <p className="t-meta">
            {finished ? "Workout complete" : "Workout discarded"}
          </p>
          <h1 className="t-page-title">{live.session.name}</h1>
          <dl className={styles.stats}>
            <div>
              <dt className="t-meta">Sets</dt>
              <dd>{logged.length}</dd>
            </div>
            <div>
              <dt className="t-meta">Volume</dt>
              <dd>
                {formatKg(volume).replace(` ${unit}`, "")}
                <span className={styles.statUnit}> {unit}</span>
              </dd>
            </div>
            {finished && duration ? (
              <div>
                <dt className="t-meta">Time</dt>
                <dd>{formatDuration(duration)}</dd>
              </div>
            ) : null}
          </dl>
          <Button size="lg" onClick={() => navigate(paths.dashboard)}>
            Back to Home
          </Button>
          {live.session.canResume ? (
            <ResumeWorkoutButton
              sessionId={live.session.id}
              name={live.session.name}
              onResumed={adopt}
            />
          ) : null}
          {finished ? (
            <NoteField
              label="Workout note"
              value={live.session.notes}
              placeholder="How did it go? Sleep, energy, anything to remember."
              disabled={direct}
              onSave={saveSessionNote}
            />
          ) : null}
        </section>
        <LoggedLifts title="Lifts" blocks={workedBlocks} disabled />
      </div>
    );
  }

  const block = currentBlock ?? live.blocks[0];
  const blockLabels = block ? setLabels(block.sets) : new Map<string, string>();
  const activeBlocks = live.blocks.filter((item) => !item.skipped);
  const exercisePosition = currentBlock
    ? activeBlocks.indexOf(currentBlock) + 1
    : activeBlocks.length;
  const earlierBlocks = workedBlocks.filter((item) => item !== currentBlock);
  const canReplace =
    currentBlock !== undefined &&
    !currentBlock.sets.some((set) => set.completed);

  const freestyle = live.session.workoutId === null;
  const anyLogged = live.blocks.some((item) =>
    item.sets.some((set) => set.completed),
  );
  const unusedExercises = (catalog ?? []).filter(
    (exercise) => !live.blocks.some((item) => item.exercise.id === exercise.id),
  );
  const addLiftsButton = (
    <Button
      variant={live.blocks.length === 0 ? "primary" : "secondary"}
      size="lg"
      disabled={busy !== null}
      onClick={() => {
        void openCatalog(() => setAddOpen(true));
      }}
    >
      Add lifts
    </Button>
  );
  const finishEarly = () => {
    const left = totalSets - completedSets;
    if (
      window.confirm(
        `Finish now? ${left} unlogged ${left === 1 ? "set" : "sets"} will be dropped.`,
      )
    ) {
      void completeWorkout();
    }
  };

  const percent = totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;

  return (
    <div className={cx(styles.page, timer.visible && styles.pageTimer)}>
      <BackBar />

      <header className={`band ${styles.header}`}>
        <p className="t-meta">
          {live.blocks.length === 0
            ? "No lifts yet"
            : allLogged
              ? "All sets logged"
              : `Exercise ${exercisePosition} of ${activeBlocks.length}`}
        </p>
        <h1 className="t-page-title">{live.session.name}</h1>
        {totalSets > 0 ? (
          <div className={styles.progress}>
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-label="Sets logged"
              aria-valuemin={0}
              aria-valuemax={totalSets}
              aria-valuenow={completedSets}
            >
              <div
                className={styles.progressFill}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="t-secondary">
              {completedSets} of {totalSets} sets
            </p>
          </div>
        ) : null}
      </header>

      <div className={styles.layout}>
        <div className={styles.mainCol}>
          {inProgress && live.blocks.length === 0 ? (
            <section className={styles.finish}>
              <h2 className="t-section">Pick your lifts</h2>
              <p className="t-secondary">
                Choose what you want to train today. You can add more at any
                point, and your program stays where it is.
              </p>
              {addLiftsButton}
            </section>
          ) : null}

          {block && !allLogged ? (
            <section className={styles.exercise} aria-label={block.exercise.name}>
              <div className={styles.exerciseHead}>
                <div>
                  <h2 className="t-exercise">{block.exercise.name}</h2>
                  <p className="t-secondary">
                    {formatMuscleGroup(block.exercise.muscleGroup)}
                    {block.exercise.name !== block.plannedName
                      ? ` · swapped in for ${block.plannedName}`
                      : ""}
                  </p>
                  {block.previous ? (
                    <>
                      <p className={`t-secondary ${styles.lastTime}`}>
                        <span className="t-meta">
                          Last time · {formatDate(block.previous.date)}
                        </span>{" "}
                        {formatPreviousSets(
                          block.previous.sets.filter(
                            (item) => item.type !== "warmup",
                          ),
                          unit,
                        ) || "warm-ups only"}
                      </p>
                      {block.previous.note ? (
                        <p className={`t-secondary ${styles.lastNote}`}>
                          “{block.previous.note}”
                        </p>
                      ) : null}
                    </>
                  ) : block.previous === null ? (
                    <p className={`t-secondary ${styles.lastTime}`}>
                      First time logging this lift.
                    </p>
                  ) : null}
                </div>
              </div>

              <div className={styles.sets}>
                {block.sets.map((set, setIndex) => (
                  <SetRow
                    key={set.id}
                    set={set}
                    label={blockLabels.get(set.id)}
                    workingSets={
                      block.sets.filter((item) => item.type !== "warmup").length
                    }
                    showPlates={block.exercise.equipment === "barbell"}
                    prescription={block.prescription}
                    current={
                      Boolean(inProgress && cursor && setIndex === cursor.setIndex)
                    }
                    draft={activeDraft}
                    disabled={busy !== null || !inProgress}
                    onChange={updateDraft}
                    onEdit={(target) => {
                      void reopenSet(target);
                    }}
                  />
                ))}
              </div>

              {inProgress ? (
                <NoteField
                  label="Note on this lift"
                  value={block.note}
                  placeholder="Cues, setup, anything that hurt."
                  disabled={direct}
                  onSave={(note) => saveLiftNote(block, note)}
                />
              ) : null}

              {inProgress && currentSet ? (
                <div className={styles.actions}>
                  {saveError ? (
                    <p className={`t-secondary ${styles.alert}`} role="alert">
                      {saveError}
                    </p>
                  ) : null}
                  <Button
                    size="lg"
                    disabled={busy !== null || !canCompleteSet(activeDraft)}
                    onClick={() => {
                      void completeCurrentSet();
                    }}
                  >
                    {busy === "set" ? "Saving…" : "Complete set"}
                  </Button>
                  <div className={styles.liftActions}>
                    <Button
                      variant="secondary"
                      disabled={busy !== null}
                      onClick={() => {
                        void editSession(() =>
                          api.sessions.addSet(sessionId, block.item.id, "warmup"),
                        );
                      }}
                    >
                      Add warm-up
                    </Button>
                    {currentSet.type === "warmup" ? (
                      <Button
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => removeWarmup(currentSet)}
                      >
                        Remove warm-up
                      </Button>
                    ) : null}
                  </div>
                  <div className={styles.liftActions}>
                    {canReplace ? (
                      <Button
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => {
                          void openCatalog(() => setReplaceOpen(true));
                        }}
                      >
                        {busy === "lift" ? "Working…" : "Replace lift"}
                      </Button>
                    ) : null}
                    {!freestyle ? (
                      <Button
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => skipLift(block)}
                      >
                        Skip lift
                      </Button>
                    ) : canReplace ? (
                      <Button
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => {
                          void editSession(() =>
                            api.sessions.removeExercise(sessionId, block.item.id),
                          );
                        }}
                      >
                        Remove lift
                      </Button>
                    ) : null}
                  </div>
                  {freestyle ? (
                    <div className={styles.liftActions}>
                      <Button
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => {
                          void editSession(() =>
                            api.sessions.addSet(sessionId, block.item.id),
                          );
                        }}
                      >
                        Add set
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={
                          busy !== null ||
                          // Warm-ups have their own button, and a lift keeps
                          // at least one working set.
                          block.sets.filter((set) => set.type !== "warmup")
                            .length <= 1 ||
                          !block.sets.some(
                            (set) => !set.completed && set.type !== "warmup",
                          )
                        }
                        onClick={() => {
                          const last = block.sets.findLast(
                            (set) => !set.completed && set.type !== "warmup",
                          );
                          if (last) {
                            void editSession(() =>
                              api.sessions.removeSet(sessionId, last.id),
                            );
                          }
                        }}
                      >
                        Remove set
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {inProgress && allLogged && (!freestyle || anyLogged) ? (
            <section className={styles.finish}>
              <h2 className="t-section">Nice work. Everything is logged.</h2>
              <p className="t-secondary">
                Check the sets below, then finish to save this workout to your history.
              </p>
              <NoteField
                label="Workout note"
                value={live.session.notes}
                placeholder="How did it go? Sleep, energy, anything to remember."
                disabled={direct}
                onSave={saveSessionNote}
              />
              {saveError ? (
                <p className={`t-secondary ${styles.alert}`} role="alert">
                  {saveError}
                </p>
              ) : null}
              <Button
                size="lg"
                disabled={busy !== null}
                onClick={() => {
                  void completeWorkout();
                }}
              >
                {busy === "workout" ? "Finishing…" : "Complete workout"}
              </Button>
            </section>
          ) : null}

          {nextBlock && inProgress && !allLogged ? (
            <p className={styles.next}>
              <span className="t-meta">Up next</span>
              <span className="t-body">{nextBlock.exercise.name}</span>
            </p>
          ) : null}

          {freestyle && inProgress && live.blocks.length > 0 ? (
            <div className={styles.liftActions}>
              {addLiftsButton}
              {anyLogged && !allLogged ? (
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={busy !== null}
                  onClick={finishEarly}
                >
                  {busy === "workout" ? "Finishing…" : "Finish workout"}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className={styles.sideCol}>
          {inProgress ? (
            <LoggedLifts
              title={allLogged ? "Review before finishing" : "Logged lifts"}
              blocks={earlierBlocks}
              disabled={busy !== null}
              onEditSet={(target) => {
                void reopenSet(target);
              }}
              onUnskip={(target) => {
                void patchLift(target.item.id, { skipped: false });
              }}
              onAddSet={
                freestyle
                  ? (target) => {
                      void editSession(() =>
                        api.sessions.addSet(sessionId, target.item.id),
                      );
                    }
                  : undefined
              }
            />
          ) : null}

          {inProgress && live.session.workoutId ? (
            <section className={styles.dayActions} aria-label="Change today's workout">
              <p className="t-meta">Not this workout today?</p>
              <UpcomingSwitcher
                currentId={live.session.workoutId}
                discardsSession
                onChanged={(next) => {
                  navigate(paths.workoutTemplate(next.workout.id), { replace: true });
                }}
              />
            </section>
          ) : null}

          {inProgress && freestyle ? (
            <Button
              variant="secondary"
              disabled={busy !== null}
              onClick={() => {
                void discardWorkout();
              }}
            >
              Discard workout
            </Button>
          ) : null}
        </div>
      </div>

      {inProgress ? (
        <RestTimer
          remainingMs={timer.remainingMs}
          totalMs={timer.totalMs}
          running={timer.running}
          onPause={timer.pause}
          onResume={timer.resume}
          onSkip={timer.skip}
        />
      ) : null}

      {addOpen ? (
        <AddLiftsSheet
          exercises={unusedExercises}
          busy={busy !== null}
          onClose={() => setAddOpen(false)}
          onAdd={(exerciseIds) => {
            void editSession(() =>
              api.sessions.addExercises(sessionId, exerciseIds),
            );
          }}
        />
      ) : null}

      {block && catalog && canReplace ? (
        <ReplaceLiftSheet
          open={replaceOpen}
          current={block.exercise}
          exercises={freestyle ? unusedExercises : catalog}
          busy={busy !== null}
          onClose={() => setReplaceOpen(false)}
          onPick={(exerciseId) => {
            void patchLift(block.item.id, { exerciseId });
          }}
        />
      ) : null}
    </div>
  );
}

export { ActiveWorkoutPage as WorkoutSessionPage };
