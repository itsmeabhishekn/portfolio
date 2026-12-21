import { Badge, Button } from "@/components/ui";
import { SetRow } from "@/features/workouts/SetRow";
import { setLabels, type SetDraft } from "@/features/workouts/setDraft";
import type { SessionBlock } from "@/services/api/map";
import type { PerformedSet } from "@/types/domain";
import styles from "./active.module.css";

const NO_DRAFT: SetDraft = { weightKg: null, reps: null, rpe: null, type: "working" };

/**
 * Lifts already worked on or skipped. While the session is open, a logged set
 * can be reopened and a skipped lift brought back; afterwards it is read-only.
 */
export function LoggedLifts({
  title,
  blocks,
  disabled,
  onEditSet,
  onUnskip,
  onAddSet,
}: {
  title: string;
  blocks: readonly SessionBlock[];
  disabled: boolean;
  onEditSet?: (set: PerformedSet) => void;
  onUnskip?: (block: SessionBlock) => void;
  /** Freestyle only: a program day keeps its planned sets. */
  onAddSet?: (block: SessionBlock) => void;
}) {
  if (blocks.length === 0) {
    return null;
  }

  return (
    <section className={styles.logged} aria-label={title}>
      <p className="t-meta">{title}</p>
      {blocks.map((block) => {
        const done = block.sets.filter((set) => set.completed);
        const labels = setLabels(block.sets);
        return (
          <div key={block.item.id} className={styles.loggedBlock}>
            <div className={styles.loggedHead}>
              <h2 className="t-exercise">{block.exercise.name}</h2>
              {block.skipped ? <Badge>Skipped</Badge> : null}
            </div>
            {block.exercise.name !== block.plannedName ? (
              <p className="t-meta">Swapped in for {block.plannedName}</p>
            ) : null}
            {block.note ? (
              <p className={`t-secondary ${styles.lastNote}`}>{block.note}</p>
            ) : null}
            {done.length > 0 ? (
              <div className={styles.sets}>
                {done.map((set) => (
                  <SetRow
                    key={set.id}
                    set={set}
                    label={labels.get(set.id)}
                    prescription={block.prescription}
                    current={false}
                    draft={NO_DRAFT}
                    disabled={disabled || block.skipped}
                    onChange={() => undefined}
                    onEdit={block.skipped ? undefined : onEditSet}
                  />
                ))}
              </div>
            ) : null}
            {block.skipped && onUnskip ? (
              <Button
                variant="secondary"
                disabled={disabled}
                onClick={() => onUnskip(block)}
              >
                Undo skip
              </Button>
            ) : null}
            {!block.skipped && onAddSet ? (
              <Button
                variant="secondary"
                disabled={disabled}
                onClick={() => onAddSet(block)}
              >
                Add set
              </Button>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
