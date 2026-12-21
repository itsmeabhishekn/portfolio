import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class UpdateSessionDto {
  @ApiPropertyOptional({
    nullable: true,
    maxLength: 1000,
    description: 'Free text; empty or null clears it',
  })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}
