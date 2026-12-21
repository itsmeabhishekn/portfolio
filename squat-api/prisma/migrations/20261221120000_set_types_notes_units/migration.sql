-- Set types (warm-ups stay out of volume and records), notes on lifts and
-- workouts, and a per-user display unit. Additive only: existing rows become
-- working sets, with no notes, shown in kg.

-- CreateEnum
CREATE TYPE "SetType" AS ENUM ('WORKING', 'WARMUP', 'DROP', 'FAILURE');

-- CreateEnum
CREATE TYPE "WeightUnit" AS ENUM ('KG', 'LB');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "weight_unit" "WeightUnit" NOT NULL DEFAULT 'KG';

-- AlterTable
ALTER TABLE "workout_sessions" ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "session_exercises" ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "sets" ADD COLUMN     "type" "SetType" NOT NULL DEFAULT 'WORKING';
