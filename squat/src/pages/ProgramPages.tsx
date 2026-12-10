import { useParams } from "react-router-dom";
import { Spinner } from "@/components/feedback/Spinner";
import { BackBar } from "@/components/navigation/BackBar";
import { EmptyState, PageHeader } from "@/components/ui";
import { WorkoutCard } from "@/features/library/WorkoutCard";
import { paths } from "@/config/paths";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { api } from "@/services/api";
import styles from "./pages.module.css";

export function ProgramDetailPage() {
  const { programId } = useParams();
  const { data, error, loading } = useAsyncValue(() => {
    if (!programId) {
      return Promise.reject(new Error("Missing program."));
    }
    return api.programs.getProgramDetail(programId);
  }, programId ?? "missing-program");

  if (loading) {
    return <Spinner label="Loading program" />;
  }

  if (error || !data) {
    return <p className={styles.error}>{error?.message ?? "Program not found."}</p>;
  }

  return (
    <div>
      <BackBar label="Library" fallback={`${paths.library}?tab=programs`} />
      <PageHeader
        eyebrow={data.program.isActive ? "Active program" : "Program"}
        title={data.program.name}
        description={data.program.description}
        meta={[
          `${data.workouts.length} ${data.workouts.length === 1 ? "workout" : "workouts"}`,
        ]}
      />
      {data.workouts.length === 0 ? (
        <EmptyState
          title="No workouts"
          body="This program does not have workout templates yet."
        />
      ) : (
        <div className={styles.grid}>
          {data.workouts.map((workout) => (
            <WorkoutCard key={workout.id} workout={workout} />
          ))}
        </div>
      )}
    </div>
  );
}
