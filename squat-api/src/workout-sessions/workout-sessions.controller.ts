import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../current-user/current-user.decorator.js';
import type { AuthenticatedUser } from '../current-user/authenticated-user.js';
import { CompleteSessionDto } from './dto/complete-session.dto.js';
import { AddExercisesDto } from './dto/add-exercises.dto.js';
import { UpdateSetDto } from './dto/update-set.dto.js';
import { UpdateSessionExerciseDto } from './dto/update-session-exercise.dto.js';
import { WorkoutSessionResponseDto } from './dto/session-response.dto.js';
import { FreestyleSessionsService } from './freestyle-sessions.service.js';
import { WorkoutSessionsService } from './workout-sessions.service.js';

@ApiTags('workout-sessions')
@Controller('workout-sessions')
export class WorkoutSessionsController {
  constructor(
    private readonly sessions: WorkoutSessionsService,
    private readonly freestyle: FreestyleSessionsService,
  ) {}

  // Declared before ':sessionId' so "in-progress" is not read as an id.
  @Get('in-progress')
  @ApiOperation({ summary: 'Get the open session, program day or freestyle' })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  @ApiNotFoundResponse({ description: 'No in-progress session' })
  getOpen(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<WorkoutSessionResponseDto> {
    return this.sessions.getOpen(user.id);
  }

  @Post('freestyle')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start an empty freestyle session or resume the open one',
  })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  startFreestyle(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<WorkoutSessionResponseDto> {
    return this.freestyle.startOrResume(user.id);
  }

  @Post(':sessionId/exercises')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add catalog lifts to a freestyle session' })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  addExercises(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
    @Body() dto: AddExercisesDto,
  ): Promise<WorkoutSessionResponseDto> {
    return this.freestyle.addExercises(sessionId, user.id, dto.exerciseIds);
  }

  @Delete(':sessionId/exercises/:sessionExerciseId')
  @ApiOperation({
    summary: 'Remove a lift with no logged sets from a freestyle session',
  })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  removeExercise(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
    @Param('sessionExerciseId', new ParseUUIDPipe({ version: '4' }))
    sessionExerciseId: string,
  ): Promise<WorkoutSessionResponseDto> {
    return this.freestyle.removeExercise(sessionId, sessionExerciseId, user.id);
  }

  @Post(':sessionId/exercises/:sessionExerciseId/sets')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add a set to a lift in a freestyle session' })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  addSet(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
    @Param('sessionExerciseId', new ParseUUIDPipe({ version: '4' }))
    sessionExerciseId: string,
  ): Promise<WorkoutSessionResponseDto> {
    return this.freestyle.addSet(sessionId, sessionExerciseId, user.id);
  }

  @Delete(':sessionId/sets/:setId')
  @ApiOperation({ summary: 'Remove an unlogged set from a freestyle session' })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  removeSet(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
    @Param('setId', new ParseUUIDPipe({ version: '4' }))
    setId: string,
  ): Promise<WorkoutSessionResponseDto> {
    return this.freestyle.removeSet(sessionId, setId, user.id);
  }

  @Post(':sessionId/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reopen a recently finished session, ending any other open one',
  })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  resume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
  ): Promise<WorkoutSessionResponseDto> {
    return this.sessions.resume(sessionId, user.id);
  }

  @Post(':sessionId/discard')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'End an open session without saving it' })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  discard(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
  ): Promise<WorkoutSessionResponseDto> {
    return this.sessions.discard(sessionId, user.id);
  }

  @Get(':sessionId')
  @ApiOperation({ summary: 'Get a performed workout session' })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
  ): Promise<WorkoutSessionResponseDto> {
    return this.sessions.getById(sessionId, user.id);
  }

  @Patch(':sessionId/sets/:setId')
  @ApiOperation({ summary: 'Update or complete a performed set' })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  updateSet(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
    @Param('setId', new ParseUUIDPipe({ version: '4' }))
    setId: string,
    @Body() dto: UpdateSetDto,
  ): Promise<WorkoutSessionResponseDto> {
    return this.sessions.updateSet(sessionId, setId, user.id, dto);
  }

  @Patch(':sessionId/exercises/:sessionExerciseId')
  @ApiOperation({
    summary: 'Skip a lift or swap it for another catalog exercise',
  })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  updateExercise(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
    @Param('sessionExerciseId', new ParseUUIDPipe({ version: '4' }))
    sessionExerciseId: string,
    @Body() dto: UpdateSessionExerciseDto,
  ): Promise<WorkoutSessionResponseDto> {
    return this.sessions.updateExercise(
      sessionId,
      sessionExerciseId,
      user.id,
      dto,
    );
  }

  @Post(':sessionId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark an in-progress session as completed' })
  @ApiOkResponse({ type: WorkoutSessionResponseDto })
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' }))
    sessionId: string,
    @Body() dto: CompleteSessionDto,
  ): Promise<WorkoutSessionResponseDto> {
    return this.sessions.complete(sessionId, user.id, dto.completedAt);
  }
}
