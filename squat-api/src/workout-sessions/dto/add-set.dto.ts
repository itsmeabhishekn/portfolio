import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { API_SET_TYPES, type ApiSetType } from '../../common/domain-map.js';

export class AddSetDto {
  @ApiPropertyOptional({
    enum: API_SET_TYPES,
    description:
      'A warm-up goes in before the first unlogged set and can be added to any open workout. Other sets go at the end, in freestyle workouts only.',
  })
  @IsOptional()
  @IsIn(API_SET_TYPES)
  type?: ApiSetType;
}
