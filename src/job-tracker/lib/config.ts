export const jobTrackerPath = "/job-tracker/";

/** OAuth comes back here. Add it to Supabase Auth > URL Configuration > Redirect URLs. */
export function jobTrackerRedirectUrl() {
  // Must match the origin that stores the session (www vs apex).
  if (typeof window !== "undefined") {
    return `${window.location.origin}${jobTrackerPath}`;
  }
  const fromEnv = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  return fromEnv ? `${fromEnv}${jobTrackerPath}` : jobTrackerPath;
}
