import { PageHeader } from "@/components/ui";
import { formatMuscleGroupList } from "@/lib/workoutMeta";
import type { MuscleGroup, Workout } from "@/types/domain";

interface WorkoutHeaderProps {
  workout: Workout;
  programName: string;
  muscleGroups: readonly MuscleGroup[];
  exerciseCount: number;
  estimatedMinutes: number;
}

export function WorkoutHeader({
  workout,
  programName,
  muscleGroups,
  exerciseCount,
  estimatedMinutes,
}: WorkoutHeaderProps) {
  return (
    <PageHeader
      eyebrow={programName}
      title={workout.name}
      description={workout.notes ?? undefined}
      meta={[
        formatMuscleGroupList(muscleGroups),
        `${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"}`,
        `~${estimatedMinutes} min`,
      ].filter((item) => item.length > 0)}
    />
  );
}
