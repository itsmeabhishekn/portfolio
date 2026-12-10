import { Badge, CardLink, EmptyState } from "@/components/ui";
import { paths } from "@/config/paths";
import type { ProgramListItem } from "@/types/domain";
import styles from "@/pages/pages.module.css";

export function ProgramList({
  programs,
}: {
  programs: readonly ProgramListItem[];
}) {
  if (programs.length === 0) {
    return (
      <EmptyState
        title="No programs"
        body="A program is a split assigned to your account. Import one for the email you sign in with."
      />
    );
  }

  return (
    <div className={styles.grid}>
      {programs.map((program) => (
        <CardLink key={program.id} to={paths.program(program.id)}>
          <div className={styles.cardTitleRow}>
            <h2 className="t-exercise">{program.name}</h2>
            {program.isActive ? <Badge tone="accent">Active</Badge> : null}
          </div>
          <p className="t-secondary">{program.description}</p>
          <div className={styles.cardMeta}>
            <span>
              {program.workoutCount}{" "}
              {program.workoutCount === 1 ? "workout" : "workouts"}
            </span>
          </div>
        </CardLink>
      ))}
    </div>
  );
}
