-- Starting a workout used to leave any other open session in progress forever.
-- Keep each user's most recently started open session and abandon the rest.
UPDATE workout_sessions AS session
SET status = 'ABANDONED', updated_at = NOW()
WHERE session.status = 'IN_PROGRESS'
  AND EXISTS (
    SELECT 1
    FROM workout_sessions AS newer
    WHERE newer.user_id = session.user_id
      AND newer.status = 'IN_PROGRESS'
      AND (newer.started_at, newer.id) > (session.started_at, session.id)
  );

-- Prisma cannot express a partial unique index. This enforces:
-- at most one IN_PROGRESS workout session per user. It covers the old
-- per-(user, workout) rule, which is dropped.
DROP INDEX IF EXISTS workout_sessions_one_in_progress_per_user_workout;

CREATE UNIQUE INDEX workout_sessions_one_in_progress_per_user
ON workout_sessions (user_id)
WHERE status = 'IN_PROGRESS';
