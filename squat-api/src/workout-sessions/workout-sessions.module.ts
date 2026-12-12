import { Module, forwardRef } from '@nestjs/common';
import { WorkoutsModule } from '../workouts/workouts.module.js';
import { FreestyleSessionsService } from './freestyle-sessions.service.js';
import { WorkoutSessionsController } from './workout-sessions.controller.js';
import { WorkoutSessionsService } from './workout-sessions.service.js';

@Module({
  imports: [forwardRef(() => WorkoutsModule)],
  controllers: [WorkoutSessionsController],
  providers: [WorkoutSessionsService, FreestyleSessionsService],
  exports: [WorkoutSessionsService],
})
export class WorkoutSessionsModule {}
