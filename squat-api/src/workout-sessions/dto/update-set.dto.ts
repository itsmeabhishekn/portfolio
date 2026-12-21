import { ApiPropertyOptional } from '@nestjs/swagger';
import { API_SET_TYPES, type ApiSetType } from '../../common/domain-map.js';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export const RPE_VALUES = [
  1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10,
] as const;

export class UpdateSetDto {
  @ApiPropertyOptional({ example: 80 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999)
  weightKg?: number;

  @ApiPropertyOptional({ example: 8 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  reps?: number;

  @ApiPropertyOptional({ example: 8, nullable: true })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsIn(RPE_VALUES)
  rpe?: number | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  completed?: boolean;

  @ApiPropertyOptional({
    enum: API_SET_TYPES,
    description: 'Warm-up sets count toward nothing in progress and history',
  })
  @IsOptional()
  @IsIn(API_SET_TYPES)
  type?: ApiSetType;

  @ApiPropertyOptional({
    example: '2026-12-21T10:30:00.000Z',
    description:
      'When the set was logged on the device. Used when the request is sent later, e.g. after being offline.',
  })
  @IsOptional()
  @IsISO8601()
  completedAt?: string;
}
