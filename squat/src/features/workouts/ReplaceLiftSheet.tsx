import { useMemo, useState } from "react";
import { BottomSheet, Input } from "@/components/ui";
import { formatEquipment, formatMuscleGroup } from "@/lib/workoutMeta";
import type { Exercise } from "@/types/domain";
import styles from "./active.module.css";

export function ReplaceLiftSheet({
  open,
  current,
  exercises,
  busy,
  onClose,
  onPick,
}: {
  open: boolean;
  current: Exercise;
  exercises: readonly Exercise[];
  busy: boolean;
  onClose: () => void;
  onPick: (exerciseId: string) => void;
}) {
  const [query, setQuery] = useState("");

  const choices = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return exercises
      .filter((exercise) => exercise.id !== current.id)
      .filter((exercise) => {
        if (!needle) {
          return true;
        }
        return (
          exercise.name.toLowerCase().includes(needle) ||
          formatMuscleGroup(exercise.muscleGroup)
            .toLowerCase()
            .includes(needle) ||
          formatEquipment(exercise.equipment).toLowerCase().includes(needle)
        );
      })
      .slice()
      .sort((left, right) => {
        const leftSame = left.muscleGroup === current.muscleGroup ? 0 : 1;
        const rightSame = right.muscleGroup === current.muscleGroup ? 0 : 1;
        if (leftSame !== rightSame) {
          return leftSame - rightSame;
        }
        return left.name.localeCompare(right.name);
      });
  }, [current, exercises, query]);

  return (
    <BottomSheet
      title={`Replace ${current.name}`}
      open={open}
      onClose={() => {
        setQuery("");
        onClose();
      }}
    >
      <div className={styles.picker}>
        <Input
          label="Search lifts"
          value={query}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
        {choices.length === 0 ? (
          <p className="t-secondary">No matching lifts in the catalog.</p>
        ) : (
          <div className={styles.choices}>
            {choices.map((exercise) => (
              <button
                key={exercise.id}
                type="button"
                className={styles.choice}
                disabled={busy}
                onClick={() => onPick(exercise.id)}
              >
                <span className={styles.choiceName}>{exercise.name}</span>
                <span className="t-meta">
                  {formatMuscleGroup(exercise.muscleGroup)} ·{" "}
                  {formatEquipment(exercise.equipment)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
