import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ApiSessionStatus } from '../../common/domain-map.js';
import {
  ExerciseResponseDto,
  WorkoutExerciseResponseDto,
} from '../../workouts/dto/workout-response.dto.js';

export class SetResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  setNumber: number;

  @ApiPropertyOptional()
  weightKg: number | null;

  @ApiPropertyOptional()
  reps: number | null;

  @ApiPropertyOptional()
  rpe: number | null;

  @ApiProperty()
  completed: boolean;

  @ApiPropertyOptional()
  completedAt: string | null;
}

export class PreviousSetDto {
  @ApiPropertyOptional()
  weightKg: number | null;

  @ApiPropertyOptional()
  reps: number | null;

  @ApiPropertyOptional()
  rpe: number | null;
}

export class PreviousPerformanceDto {
  @ApiProperty({ description: 'When that workout was finished' })
  date: string;

  @ApiProperty({ type: [PreviousSetDto], description: 'Logged sets, in order' })
  sets: PreviousSetDto[];
}

export class SessionExerciseResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  order: number;

  @ApiProperty({ type: ExerciseResponseDto })
  exercise: ExerciseResponseDto;

  @ApiProperty({ type: WorkoutExerciseResponseDto })
  prescription: WorkoutExerciseResponseDto;

  @ApiProperty({ type: [SetResponseDto] })
  sets: SetResponseDto[];

  @ApiProperty()
  skipped: boolean;

  @ApiPropertyOptional({
    type: PreviousPerformanceDto,
    nullable: true,
    description:
      'The last time this lift was done. Only sent for an open session; null if never done.',
  })
  previous?: PreviousPerformanceDto | null;
}

export class WorkoutSessionResponseDto {
  @ApiProperty()
  id: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Null for a freestyle session',
  })
  workoutId: string | null;

  @ApiProperty()
  name: string;

  @ApiProperty({ example: 'in_progress' })
  status: ApiSessionStatus;

  @ApiProperty()
  startedAt: string;

  @ApiPropertyOptional()
  completedAt: string | null;

  @ApiProperty({ description: 'Finished recently enough to be reopened' })
  canResume: boolean;

  @ApiProperty({ type: [SessionExerciseResponseDto] })
  exercises: SessionExerciseResponseDto[];
}
