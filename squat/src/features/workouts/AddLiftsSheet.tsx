import { useMemo, useState } from "react";
import { BottomSheet, Button, Input } from "@/components/ui";
import { cx } from "@/lib/cx";
import {
  formatEquipment,
  formatMuscleGroup,
  matchesExercise,
} from "@/lib/workoutMeta";
import type { Exercise, MuscleGroup } from "@/types/domain";
import styles from "./active.module.css";

/**
 * Picks one or more lifts for a freestyle workout. Mount it only while it is
 * open, so each visit starts with an empty selection.
 */
export function AddLiftsSheet({
  exercises,
  busy,
  onClose,
  onAdd,
}: {
  exercises: readonly Exercise[];
  busy: boolean;
  onClose: () => void;
  onAdd: (exerciseIds: readonly string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [picked, setPicked] = useState<readonly string[]>([]);

  const muscles = useMemo(
    () => [...new Set(exercises.map((exercise) => exercise.muscleGroup))],
    [exercises],
  );
  const choices = useMemo(
    () =>
      exercises
        .filter((exercise) => muscle === null || exercise.muscleGroup === muscle)
        .filter((exercise) => matchesExercise(exercise, query))
        .sort((left, right) => left.name.localeCompare(right.name)),
    [exercises, muscle, query],
  );

  const toggle = (exerciseId: string) => {
    setPicked((current) =>
      current.includes(exerciseId)
        ? current.filter((id) => id !== exerciseId)
        : [...current, exerciseId],
    );
  };

  return (
    <BottomSheet title="Add lifts" open onClose={onClose}>
      <div className={styles.picker}>
        <Input
          label="Search lifts"
          value={query}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className={styles.rpeRow} role="group" aria-label="Muscle group">
          <button
            type="button"
            className={cx(styles.rpeChip, muscle === null && styles.rpeOn)}
            aria-pressed={muscle === null}
            onClick={() => setMuscle(null)}
          >
            All
          </button>
          {muscles.map((group) => (
            <button
              key={group}
              type="button"
              className={cx(styles.rpeChip, muscle === group && styles.rpeOn)}
              aria-pressed={muscle === group}
              onClick={() => setMuscle(group)}
            >
              {formatMuscleGroup(group)}
            </button>
          ))}
        </div>
        {choices.length === 0 ? (
          <p className="t-secondary">No matching lifts in the catalog.</p>
        ) : (
          <div className={styles.choices}>
            {choices.map((exercise) => {
              const position = picked.indexOf(exercise.id);
              return (
                <button
                  key={exercise.id}
                  type="button"
                  className={cx(
                    styles.choice,
                    position !== -1 && styles.choicePicked,
                  )}
                  aria-pressed={position !== -1}
                  disabled={busy}
                  onClick={() => toggle(exercise.id)}
                >
                  <span className={styles.choiceName}>{exercise.name}</span>
                  <span className="t-meta">
                    {formatMuscleGroup(exercise.muscleGroup)} ·{" "}
                    {formatEquipment(exercise.equipment)}
                    {position !== -1 ? ` · Added as #${position + 1}` : ""}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <Button
          size="lg"
          disabled={busy || picked.length === 0}
          onClick={() => onAdd(picked)}
        >
          {busy
            ? "Adding…"
            : picked.length === 0
              ? "Pick lifts to add"
              : `Add ${picked.length} ${picked.length === 1 ? "lift" : "lifts"}`}
        </Button>
      </div>
    </BottomSheet>
  );
}
