import { NumberInput } from "@/components/ui";
import { formatRepTarget } from "@/lib/format";
import { cx } from "@/lib/cx";
import { PLATES, platesPerSide, useBarWeight } from "@/lib/plates";
import {
  formatWeight,
  fromDisplay,
  loadableKg,
  toDisplay,
  useWeightUnit,
  weightStep,
} from "@/lib/units";
import {
  MAX_REPS,
  MAX_WEIGHT_KG,
  RPE_OPTIONS,
  SET_TYPE_LABELS,
  type SetDraft,
} from "@/features/workouts/setDraft";
import type {
  PerformedSet,
  SetType,
  WeightUnit,
  WorkoutExercise,
} from "@/types/domain";
import styles from "./active.module.css";

export type { SetDraft };

const TYPE_ORDER: readonly SetType[] = ["working", "warmup", "drop", "failure"];

interface SetRowProps {
  set: PerformedSet;
  /** "Set 2", "Warm-up 1": warm-ups are counted apart from the work. */
  label?: string;
  /** How many sets the work is ("Set 2 of 3"); warm-ups are not counted. */
  workingSets?: number;
  prescription: WorkoutExercise;
  current: boolean;
  draft: SetDraft;
  disabled: boolean;
  /** Show plates per side under the weight (barbell lifts). */
  showPlates?: boolean;
  onChange: (draft: SetDraft) => void;
  /** Reopens a completed set for correction. Omitted where sets are read-only. */
  onEdit?: (set: PerformedSet) => void;
}

/** "Per side: 25 + 10 + 1.25", or why it cannot be loaded. */
function PlateLine({ weightKg, unit }: { weightKg: number; unit: WeightUnit }) {
  const bar = useBarWeight(unit);
  const total = toDisplay(weightKg, unit);
  const load = platesPerSide(total, bar, PLATES[unit]);
  let text: string;
  if (load === null) {
    text = `Lighter than the ${bar} ${unit} bar`;
  } else if (load.perSide.length === 0 && load.leftOver === 0) {
    text = `Just the ${bar} ${unit} bar`;
  } else {
    text = `Per side: ${load.perSide.join(" + ") || "nothing"}`;
    if (load.leftOver > 0) {
      text += ` (${load.leftOver} ${unit} short of standard plates)`;
    }
  }
  return <p className={`t-secondary ${styles.plates}`}>{text}</p>;
}

export function SetRow({
  set,
  label,
  workingSets,
  prescription,
  current,
  draft,
  disabled,
  showPlates = false,
  onChange,
  onEdit,
}: SetRowProps) {
  const unit = useWeightUnit();
  const name = label ?? `Set ${set.setNumber}`;
  const warmup = set.type === "warmup";

  if (!current) {
    // Logged sets show what was lifted; later sets show the plan, muted.
    const planned = !set.completed;
    // Older stored copies have no type; those are plain working sets.
    const tag =
      set.type === "drop" || set.type === "failure"
        ? ` · ${SET_TYPE_LABELS[set.type]}`
        : "";
    return (
      <div
        className={cx(
          styles.setSummary,
          set.completed && styles.setComplete,
          planned && styles.setPlanned,
          warmup && styles.setWarmup,
        )}
      >
        <span className="t-meta">
          {name}
          {tag}
        </span>
        <span className="t-body">
          {set.weightKg == null
            ? "—"
            : formatWeight(
                set.completed ? set.weightKg : loadableKg(set.weightKg, unit),
                unit,
              )}
        </span>
        <span className="t-body">
          {set.reps != null
            ? `${set.reps} reps`
            : planned && !warmup
              ? formatRepTarget(prescription.targetReps)
              : "—"}
        </span>
        {set.completed && onEdit ? (
          <button
            type="button"
            className={styles.editSet}
            disabled={disabled}
            aria-label={`Edit ${name}`}
            onClick={() => onEdit(set)}
          >
            {set.rpe == null ? "Edit" : `RPE ${set.rpe} · Edit`}
          </button>
        ) : (
          <span className={`t-secondary ${styles.setStatus}`}>
            {set.completed
              ? set.rpe == null
                ? "Done"
                : `RPE ${set.rpe}`
              : "Planned"}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={styles.currentSet}>
      <p className="t-meta">
        {warmup
          ? name
          : `${name} of ${workingSets ?? prescription.targetSets} · ${formatRepTarget(prescription.targetReps)}`}
      </p>
      <div className={styles.inputs}>
        <NumberInput
          label="Weight"
          suffix={unit}
          value={draft.weightKg === null ? null : toDisplay(draft.weightKg, unit)}
          min={0}
          max={toDisplay(MAX_WEIGHT_KG, unit)}
          step={weightStep(unit)}
          disabled={disabled}
          onChange={(value) =>
            onChange({
              ...draft,
              weightKg: value === null ? null : fromDisplay(value, unit),
            })
          }
        />
        <NumberInput
          label="Reps"
          value={draft.reps}
          min={1}
          max={MAX_REPS}
          step={1}
          integer
          disabled={disabled}
          onChange={(reps) => onChange({ ...draft, reps })}
        />
      </div>
      {showPlates && draft.weightKg !== null ? (
        <PlateLine weightKg={draft.weightKg} unit={unit} />
      ) : null}
      <div className={styles.rpe} role="group" aria-label="Set type">
        <p className="t-meta">Set type</p>
        <div className={styles.rpeRow}>
          {TYPE_ORDER.map((type) => (
            <button
              key={type}
              type="button"
              className={cx(styles.rpeChip, draft.type === type && styles.rpeOn)}
              disabled={disabled}
              aria-pressed={draft.type === type}
              onClick={() => onChange({ ...draft, type })}
            >
              {SET_TYPE_LABELS[type]}
            </button>
          ))}
        </div>
      </div>
      {draft.type === "warmup" ? null : (
        <div className={styles.rpe} role="group" aria-label="RPE">
          <p className="t-meta">RPE optional</p>
          <div className={styles.rpeRow}>
            <button
              type="button"
              className={cx(styles.rpeChip, draft.rpe === null && styles.rpeOn)}
              disabled={disabled}
              aria-pressed={draft.rpe === null}
              onClick={() => onChange({ ...draft, rpe: null })}
            >
              Skip
            </button>
            {RPE_OPTIONS.map((value) => (
              <button
                key={value}
                type="button"
                className={cx(styles.rpeChip, draft.rpe === value && styles.rpeOn)}
                disabled={disabled}
                aria-pressed={draft.rpe === value}
                onClick={() => onChange({ ...draft, rpe: value })}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
