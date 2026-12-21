import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import {
  API_WEIGHT_UNITS,
  type ApiWeightUnit,
} from '../../common/domain-map.js';

export class AuthUserDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  displayName: string;

  @ApiProperty({
    description:
      'True for the public demo account: every write is refused with 403.',
  })
  readOnly: boolean;

  @ApiProperty({
    enum: API_WEIGHT_UNITS,
    description: 'Unit to show and enter weights in. The API always uses kg.',
  })
  weightUnit: ApiWeightUnit;
}

export class UpdatePreferencesDto {
  @ApiProperty({ enum: API_WEIGHT_UNITS })
  @IsIn(API_WEIGHT_UNITS)
  weightUnit: ApiWeightUnit;
}

export class AuthSessionDto {
  @ApiProperty({ description: 'Send as `Authorization: Bearer <token>`' })
  token: string;

  @ApiProperty({ type: AuthUserDto })
  user: AuthUserDto;
}
