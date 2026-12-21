import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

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

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 1000,
    description: 'Note on this lift (cues, pain, setup). Can be edited after the workout.',
  })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}
