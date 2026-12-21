import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional } from 'class-validator';

export class CompleteSessionDto {
  @ApiPropertyOptional({
    example: '2026-12-21T11:15:00.000Z',
    description:
      'When the workout was finished on the device. Used when the request is sent later, e.g. after being offline.',
  })
  @IsOptional()
  @IsISO8601()
  completedAt?: string;
}
