export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/**
 * The one Google account allowed into the job tracker. Supabase RLS enforces it
 * too; this only picks the screen to show. The habit tracker takes every account
 * on its allowlist and asks Supabase instead.
 */
export const allowedEmail = (
  process.env.NEXT_PUBLIC_HTRACKER_ALLOWED_EMAIL ?? ""
).trim().toLowerCase();

export const isConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export function isAllowedEmail(email: string | null | undefined): boolean {
  return !allowedEmail || (email ?? "").toLowerCase() === allowedEmail;
}

/**
 * Absolute URL that OAuth returns to, for an app path like "/htracker/".
 * Every app path must be listed in Supabase Auth > URL Configuration > Redirect URLs.
 */
export function authRedirectUrl(path: string): string {
  // Must match the origin that stores the session (www vs apex).
  if (typeof window !== "undefined") {
    return `${window.location.origin}${path}`;
  }
  const fromEnv = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  return fromEnv ? `${fromEnv}${path}` : path;
}
