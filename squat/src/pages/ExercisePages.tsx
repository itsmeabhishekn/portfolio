import { useParams } from "react-router-dom";
import { formatWeight, getWeightUnit, toDisplay } from "@/lib/units";
import { TrendBars } from "@/components/charts/TrendBars";
import { LoadError } from "@/components/feedback/LoadError";
import { Skeleton } from "@/components/feedback/Spinner";
import { BackBar } from "@/components/navigation/BackBar";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { paths } from "@/config/paths";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { formatDate, formatKg } from "@/lib/format";
import { formatEquipment, formatMuscleGroup } from "@/lib/workoutMeta";
import { api } from "@/services/api";
import { loadFailureCopy } from "@/services/api/client";
import styles from "./pages.module.css";

async function loadExercise(exerciseId: string) {
  const [exercise, progress] = await Promise.all([
    api.exercises.getExercise(exerciseId),
    // Your history with the lift is extra; the catalog entry still shows without it.
    api.progress.getProgress().catch(() => null),
  ]);
  return {
    exercise,
    record:
      progress?.records.find((item) => item.exerciseId === exerciseId) ?? null,
    series:
      progress?.series.find((item) => item.exerciseId === exerciseId) ?? null,
  };
}

export function ExerciseDetailPage() {
  const { exerciseId } = useParams();
  const { data, error, loading, reload } = useAsyncValue(() => {
    if (!exerciseId) {
      return Promise.reject(new Error("Missing exercise."));
    }
    return loadExercise(exerciseId);
  }, exerciseId ?? "missing-exercise");

  if (loading) {
    return (
      <div className={styles.stack} aria-busy="true">
        <Skeleton width="30%" height="1rem" />
        <Skeleton width="60%" height="2rem" />
        <Skeleton height="10rem" />
      </div>
    );
  }

  if (error || !data) {
    const copy = loadFailureCopy(error);
    return <LoadError title="Couldn't load this lift." body={copy.body} onRetry={reload} />;
  }

  const { exercise, record, series } = data;
  const region = exercise.region ?? formatMuscleGroup(exercise.muscleGroup);
  const focus = exercise.focus ?? formatMuscleGroup(exercise.muscleGroup);
  const meta = [region, focus, formatEquipment(exercise.equipment)].filter(
    (part, index, parts) => parts.indexOf(part) === index,
  );
  const points = series?.points ?? [];
  const recent = points.slice(-6).reverse();

  return (
    <div>
      <BackBar label="Library" fallback={`${paths.library}?tab=exercises`} />
      <PageHeader
        eyebrow={exercise.targetSubdivision ?? undefined}
        title={exercise.name}
        meta={meta}
      />

      {points.length === 0 ? (
        <EmptyState
          title="Not logged yet"
          body="Your best set, estimated 1RM, and recent sessions for this lift show up here after you log it."
        />
      ) : (
        <div className={styles.columns}>
          <Card>
            <p className="t-meta">Personal record</p>
            {record ? (
              <>
                <p className={styles.bigMetric}>
                  {formatWeight(record.weightKg)} × {record.reps}
                </p>
                <p className="t-secondary">
                  Estimated 1RM {formatWeight(record.estimated1RmKg)} ·{" "}
                  {formatDate(record.achievedAt)}
                </p>
              </>
            ) : (
              <p className="t-secondary">
                Log a loaded set to set a record.
              </p>
            )}
            <div className={styles.chartSpace}>
              <TrendBars
                label={`${exercise.name} estimated 1RM by session`}
                unit={getWeightUnit()}
                points={points.slice(-12).map((point) => ({
                  key: point.sessionId,
                  date: point.date,
                  value: toDisplay(point.estimated1RmKg),
                }))}
              />
            </div>
          </Card>

          <section className={styles.section} aria-labelledby="recent-sessions">
            <h2 className="t-section" id="recent-sessions">
              Recent sessions
            </h2>
            <Card className={styles.table}>
              <ul>
                {recent.map((point) => (
                  <li key={point.sessionId} className={styles.tableRow}>
                    <span className={styles.tableName}>{formatDate(point.date)}</span>
                    <span className={styles.tableValue}>
                      Top set {formatWeight(point.topWeightKg)}
                    </span>
                    <span className={styles.tableNote}>
                      {formatKg(point.volumeKg)} volume
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        </div>
      )}
    </div>
  );
}
