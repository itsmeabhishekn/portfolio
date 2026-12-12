import { useMemo, useState } from "react";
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
import { SetRow } from "@/features/workouts/SetRow";
import {
  canCompleteSet,
  draftForSet,
  type SetDraft,
} from "@/features/workouts/setDraft";
import { useRestTimer } from "@/features/workouts/useRestTimer";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { BackBar } from "@/components/navigation/BackBar";
import { useToast } from "@/hooks/useToast";
import { cx } from "@/lib/cx";
import { formatDuration, formatKg } from "@/lib/format";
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
    return api.sessions.getSessionDetail(sessionId);
  }, sessionId ?? "missing-session");

  const [patched, setPatched] = useState<SessionDetail | null>(null);
  const [draft, setDraft] = useState<SetDraft>({
    weightKg: null,
    reps: null,
    rpe: null,
  });
  const [draftSetId, setDraftSetId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"set" | "workout" | "lift" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [catalog, setCatalog] = useState<readonly Exercise[] | null>(null);

  const live =
    patched && sessionId && patched.session.id === sessionId ? patched : data;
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
        ? draftForSet(currentSet, currentBlock.sets, currentBlock.prescription)
        : draft;

  const updateDraft = (next: SetDraft) => {
    if (!currentSet) {
      return;
    }
    setDraftSetId(currentSet.id);
    setDraft(next);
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
    setBusy("set");
    setSaveError(null);
    try {
      const next = await api.sessions.updateSet(sessionId, currentSet.id, {
        weightKg: activeDraft.weightKg ?? undefined,
        reps: activeDraft.reps ?? undefined,
        rpe: activeDraft.rpe,
        completed: true,
      });
      setPatched(next);
      const moreWork = firstIncomplete(next.blocks) !== null;
      if (moreWork && currentBlock.prescription.restSeconds > 0) {
        timer.start(currentBlock.prescription.restSeconds);
      } else {
        timer.skip();
      }
    } catch (caught: unknown) {
      const message =
        caught instanceof ApiError
          ? caught.message
          : "We couldn't save that set. Try again.";
      setSaveError(message);
      pushToast(message, "error");
    } finally {
      setBusy(null);
    }
  };

  const completeWorkout = async () => {
    if (!sessionId || !live || busy || !inProgress) {
      return;
    }
    setBusy("workout");
    setSaveError(null);
    try {
      const next = await api.sessions.completeSession(sessionId);
      setPatched(next);
      timer.skip();
    } catch (caught: unknown) {
      const message =
        caught instanceof ApiError
          ? caught.message
          : "We couldn't complete that request. Try again.";
      setSaveError(message);
      pushToast(message, "error");
    } finally {
      setBusy(null);
    }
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
      const next = await api.sessions.updateSessionExercise(
        sessionId,
        sessionExerciseId,
        input,
      );
      setPatched(next);
      setReplaceOpen(false);
      timer.skip();
    } catch (caught: unknown) {
      const message =
        caught instanceof ApiError
          ? caught.message
          : "We couldn't update that lift. Try again.";
      setSaveError(message);
      pushToast(message, "error");
    } finally {
      setBusy(null);
    }
  };

  /** Adds or removes lifts and sets. Rest keeps running: the plan changed, not the set. */
  const editFreestyle = async (request: () => Promise<SessionDetail>) => {
    if (busy) {
      return;
    }
    setBusy("lift");
    setSaveError(null);
    try {
      setPatched(await request());
      setAddOpen(false);
    } catch (caught: unknown) {
      const message =
        caught instanceof ApiError
          ? caught.message
          : "We couldn't update this workout. Try again.";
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
      await api.sessions.discardSession(sessionId);
      timer.skip();
      navigate(paths.dashboard, { replace: true });
    } catch (caught: unknown) {
      pushToast(
        caught instanceof ApiError
          ? caught.message
          : "We couldn't discard this workout. Try again.",
        "error",
      );
      setBusy(null);
    }
  };

  const reopenSet = async (set: PerformedSet) => {
    if (!sessionId || busy || !inProgress) {
      return;
    }
    setBusy("set");
    setSaveError(null);
    try {
      const next = await api.sessions.updateSet(sessionId, set.id, {
        completed: false,
      });
      setPatched(next);
      // Start the reopened set from its logged numbers, not a stale draft.
      setDraftSetId(null);
    } catch (caught: unknown) {
      const message =
        caught instanceof ApiError
          ? caught.message
          : "We couldn't reopen that set. Try again.";
      setSaveError(message);
      pushToast(message, "error");
    } finally {
      setBusy(null);
    }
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
    } catch {
      pushToast("Couldn't load the catalog.", "error");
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
    const logged = live.blocks
      .flatMap((item) => item.sets)
      .filter((set) => set.completed);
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
                {formatKg(volume).replace(" kg", "")}
                <span className={styles.statUnit}> kg</span>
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
              onResumed={setPatched}
            />
          ) : null}
        </section>
        <LoggedLifts title="Lifts" blocks={workedBlocks} disabled />
      </div>
    );
  }

  const block = currentBlock ?? live.blocks[0];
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
                </div>
              </div>

              <div className={styles.sets}>
                {block.sets.map((set, setIndex) => (
                  <SetRow
                    key={set.id}
                    set={set}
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
                          void editFreestyle(() =>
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
                          void editFreestyle(() =>
                            api.sessions.addSet(sessionId, block.item.id),
                          );
                        }}
                      >
                        Add set
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={busy !== null || block.sets.length === 1}
                        onClick={() => {
                          const last = block.sets.findLast(
                            (set) => !set.completed,
                          );
                          if (last) {
                            void editFreestyle(() =>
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
                      void editFreestyle(() =>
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
            void editFreestyle(() =>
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
