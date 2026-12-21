import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentSessionScope,
  CurrentUser,
} from '../current-user/current-user.decorator.js';
import type { AuthenticatedUser } from '../current-user/authenticated-user.js';
import { Public } from '../current-user/public.decorator.js';
import { AuthService } from './auth.service.js';
import type { SessionScope } from './session-token.service.js';
import {
  AuthSessionDto,
  AuthUserDto,
  UpdatePreferencesDto,
} from './dto/auth-response.dto.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('demo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start a read-only session on the public demo account',
    description:
      'Returns a 2-hour token. Any non-GET request made with it is refused with 403.',
  })
  @ApiOkResponse({ type: AuthSessionDto })
  @ApiNotFoundResponse({ description: 'Demo is switched off or not seeded' })
  signInAsDemo(): Promise<AuthSessionDto> {
    return this.auth.signInAsDemo();
  }

  @Get('me')
  @ApiOperation({ summary: 'Get the authenticated user' })
  @ApiOkResponse({ type: AuthUserDto })
  async me(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentSessionScope() scope: SessionScope,
  ): Promise<AuthUserDto> {
    return {
      ...user,
      readOnly: scope === 'demo',
      weightUnit: await this.auth.weightUnit(user.id),
    };
  }

  @Patch('me/preferences')
  @ApiOperation({ summary: "Change the user's display preferences" })
  @ApiOkResponse({ type: AuthUserDto })
  async updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePreferencesDto,
  ): Promise<AuthUserDto> {
    await this.auth.setWeightUnit(user.id, dto.weightUnit);
    return { ...user, readOnly: false, weightUnit: dto.weightUnit };
  }
}
