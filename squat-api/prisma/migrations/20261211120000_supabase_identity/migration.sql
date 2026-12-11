-- Squat signs in through the portfolio's Supabase project, shared with the
-- habit tracker and job tracker. A user is now keyed on the Supabase user id.
--
-- Nothing is deleted. A row from the Google sign-in era keeps its numeric
-- Google subject here until its owner signs in through Supabase, when the API
-- claims it by its Google-verified email (AuthService.resolveUser).
ALTER TABLE "users" RENAME COLUMN "google_sub" TO "auth_subject";

ALTER INDEX "users_google_sub_key" RENAME TO "users_auth_subject_key";
