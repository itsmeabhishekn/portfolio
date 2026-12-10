import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../current-user/current-user.decorator.js';
import type { AuthenticatedUser } from '../current-user/authenticated-user.js';
import {
  HistoryItemDto,
  ProgressResponseDto,
} from './dto/progress-response.dto.js';
import { ProgressService } from './progress.service.js';

@ApiTags('progress')
@Controller('progress')
export class ProgressController {
  constructor(private readonly progress: ProgressService) {}

  @Get()
  @ApiOperation({
    summary: 'Personal records and per-lift strength and volume trends',
  })
  @ApiOkResponse({ type: ProgressResponseDto })
  summary(@CurrentUser() user: AuthenticatedUser): Promise<ProgressResponseDto> {
    return this.progress.progress(user.id);
  }

  @Get('history')
  @ApiOperation({ summary: 'Completed sessions, newest first' })
  @ApiOkResponse({ type: [HistoryItemDto] })
  history(@CurrentUser() user: AuthenticatedUser): Promise<HistoryItemDto[]> {
    return this.progress.history(user.id);
  }
}
