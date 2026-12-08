import { ApiProperty } from '@nestjs/swagger';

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
}

export class AuthSessionDto {
  @ApiProperty({ description: 'Send as `Authorization: Bearer <token>`' })
  token: string;

  @ApiProperty({ type: AuthUserDto })
  user: AuthUserDto;
}
