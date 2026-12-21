import { Injectable } from '@nestjs/common';
import { decimalToNumber } from '../common/domain-map.js';
import { PrismaService } from '../database/prisma.service.js';
import { FREESTYLE_NAME } from '../workout-sessions/freestyle.js';
import { canResume } from '../workout-sessions/resume.js';
import type {
  HistoryItemDto,
  ProgressResponseDto,
} from './dto/progress-response.dto.js';
import {
  buildProgress,
  summarizeSession,
  type LoggedSession,
} from './progress-math.js';

/** Enough history for the Sessions list and any realistic day streak. */
export const HISTORY_LIMIT = 200;

@Injectable()
export class ProgressService {
  constructor(private readonly prisma: PrismaService) {}

  async history(currentUserId: string): Promise<HistoryItemDto[]> {
    const sessions = await this.loadCompleted(currentUserId, HISTORY_LIMIT);
    return sessions.map((session) => ({
      ...summarizeSession(session),
      canResume: canResume(session.completedAt),
    }));
  }

  async progress(currentUserId: string): Promise<ProgressResponseDto> {
    return buildProgress(await this.loadCompleted(currentUserId));
  }

  private async loadCompleted(
    currentUserId: string,
    take?: number,
  ): Promise<LoggedSession[]> {
    const rows = await this.prisma.workoutSession.findMany({
      where: { userId: currentUserId, status: 'COMPLETED' },
      orderBy: { completedAt: 'desc' },
      ...(take === undefined ? {} : { take }),
      include: {
        workout: { select: { name: true } },
        exercises: {
          orderBy: { order: 'asc' },
          include: {
            exercise: { select: { id: true, name: true } },
            sets: { orderBy: { setNumber: 'asc' } },
          },
        },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      workoutId: row.workoutId,
      name: row.workout?.name ?? FREESTYLE_NAME,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
      exercises: row.exercises.map((item) => ({
        exerciseId: item.exercise.id,
        exerciseName: item.exercise.name,
        sets: item.sets.map((set) => ({
          weightKg: decimalToNumber(set.weightKg),
          reps: set.reps,
          completedAt: set.completedAt,
          warmup: set.type === 'WARMUP',
        })),
      })),
    }));
  }
}
