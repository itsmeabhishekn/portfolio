/**
 * The public demo account's auth subject. Supabase user ids are UUIDs, so this
 * value can never come from a real sign-in. Created by `npm run demo:seed`.
 *
 * Kept free of imports so scripts/seed-demo.ts can use it without loading Nest.
 */
export const DEMO_AUTH_SUBJECT = 'squat-demo';
