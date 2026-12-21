import type {
  Exercise,
  Set,
  SessionExercise,
  Workout,
  WorkoutExercise,
  WorkoutSession,
} from '@prisma/client';
import {
  decimalToNumber,
  toApiSessionStatus,
  toApiSetType,
} from '../common/domain-map.js';
import { freestylePrescription, FREESTYLE_NAME } from './freestyle.js';
import { canResume } from './resume.js';
import { toExerciseDto, toWorkoutExerciseDto } from '../workouts/workout.mapper.js';
import type {
  PreviousPerformanceDto,
  SessionExerciseResponseDto,
  SetResponseDto,
  WorkoutSessionResponseDto,
} from './dto/session-response.dto.js';

type SessionGraph = WorkoutSession & {
  workout: Workout | null;
  exercises: (SessionExercise & {
    exercise: Exercise;
    workoutExercise: (WorkoutExercise & { exercise: Exercise }) | null;
    sets: Set[];
  })[];
};

function toSetDto(set: Set): SetResponseDto {
  return {
    id: set.id,
    setNumber: set.setNumber,
    weightKg: decimalToNumber(set.weightKg),
    reps: set.reps,
    rpe: decimalToNumber(set.rpe),
    completed: set.completedAt !== null,
    completedAt: set.completedAt?.toISOString() ?? null,
    type: toApiSetType(set.type),
  };
}

function toSessionExerciseDto(
  item: SessionGraph['exercises'][number],
  previous?: ReadonlyMap<string, PreviousPerformanceDto | null>,
): SessionExerciseResponseDto {
  return {
    id: item.id,
    order: item.order,
    exercise: toExerciseDto(item.exercise),
    prescription: item.workoutExercise
      ? toWorkoutExerciseDto(item.workoutExercise)
      : freestylePrescription(item),
    sets: item.sets
      .slice()
      .sort((a, b) => a.setNumber - b.setNumber)
      .map(toSetDto),
    skipped: item.skippedAt != null,
    note: item.note ?? null,
    ...(previous ? { previous: previous.get(item.exerciseId) ?? null } : {}),
  };
}

export function toSessionDto(
  session: SessionGraph,
  previous?: ReadonlyMap<string, PreviousPerformanceDto | null>,
): WorkoutSessionResponseDto {
  return {
    id: session.id,
    workoutId: session.workoutId,
    name: session.workout?.name ?? FREESTYLE_NAME,
    status: toApiSessionStatus(session.status),
    startedAt: session.startedAt.toISOString(),
    completedAt: session.completedAt?.toISOString() ?? null,
    canResume: canResume(session.completedAt),
    note: session.note ?? null,
    exercises: session.exercises
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((item) => toSessionExerciseDto(item, previous)),
  };
}
