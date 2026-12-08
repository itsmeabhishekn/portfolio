import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

export class UpdateSessionExerciseDto {
  @ApiPropertyOptional({
    description: 'Skip this lift for the rest of the session without logging sets',
  })
  @IsOptional()
  @IsBoolean()
  skipped?: boolean;

  @ApiPropertyOptional({
    description: 'Swap in a different catalog exercise; sets and reps stay',
  })
  @IsOptional()
  @IsUUID('4')
  exerciseId?: string;
}
