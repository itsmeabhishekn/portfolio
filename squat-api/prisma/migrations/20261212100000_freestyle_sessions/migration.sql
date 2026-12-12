-- A freestyle session is built lift by lift and follows no program day, so it
-- has no workout and its lifts have no planned slot. Existing rows keep theirs.
ALTER TABLE "workout_sessions" ALTER COLUMN "workout_id" DROP NOT NULL;

ALTER TABLE "session_exercises" ALTER COLUMN "workout_exercise_id" DROP NOT NULL;
