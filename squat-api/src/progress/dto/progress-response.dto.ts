import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class HistoryItemDto {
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

  @ApiProperty()
  startedAt: string;

  @ApiPropertyOptional({ nullable: true })
  completedAt: string | null;

  @ApiPropertyOptional({ nullable: true })
  durationMinutes: number | null;

  @ApiProperty({ description: 'Finished recently enough to be reopened' })
  canResume: boolean;

  @ApiProperty({ type: [String] })
  exerciseNames: string[];

  @ApiProperty({ description: 'Completed sets' })
  setCount: number;

  @ApiProperty({ description: 'Sum of weight × reps over completed sets' })
  volumeKg: number;
}

export class PersonalRecordDto {
  @ApiProperty()
  exerciseId: string;

  @ApiProperty()
  exerciseName: string;

  @ApiProperty()
  sessionId: string;

  @ApiProperty()
  weightKg: number;

  @ApiProperty()
  reps: number;

  @ApiProperty({ description: 'Epley estimated one-rep max' })
  estimated1RmKg: number;

  @ApiProperty()
  achievedAt: string;
}

export class LatestPersonalRecordDto extends PersonalRecordDto {
  @ApiPropertyOptional({
    nullable: true,
    description: 'Gain over the previous best estimated 1RM',
  })
  deltaKg: number | null;
}

export class ProgressPointDto {
  @ApiProperty()
  sessionId: string;

  @ApiProperty()
  date: string;

  @ApiProperty()
  estimated1RmKg: number;

  @ApiProperty()
  topWeightKg: number;

  @ApiProperty()
  volumeKg: number;
}

export class ExerciseSeriesDto {
  @ApiProperty()
  exerciseId: string;

  @ApiProperty()
  exerciseName: string;

  @ApiProperty({ type: [ProgressPointDto] })
  points: ProgressPointDto[];
}

export class ProgressResponseDto {
  @ApiProperty({ type: [PersonalRecordDto] })
  records: PersonalRecordDto[];

  @ApiProperty({ type: [ExerciseSeriesDto] })
  series: ExerciseSeriesDto[];

  @ApiPropertyOptional({ type: LatestPersonalRecordDto, nullable: true })
  latestRecord: LatestPersonalRecordDto | null;
}
