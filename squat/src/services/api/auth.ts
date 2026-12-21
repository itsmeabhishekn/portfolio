import { apiRequest } from "@/services/api/client";
import { parseAuthSession, parseUser } from "@/services/api/map";
import { setDemoToken } from "@/services/api/session";
import type { User, WeightUnit } from "@/types/domain";

/** Read-only session on the public demo account (POST /auth/demo). */
export async function signInAsDemo(): Promise<User> {
  const session = await apiRequest("/auth/demo", {
    method: "POST",
    parse: parseAuthSession,
  });
  setDemoToken(session.token);
  return session.user;
}

/** The Squat user for the current token, created by the API on first use. */
export function getCurrentUser(): Promise<User> {
  return apiRequest("/auth/me", { parse: parseUser });
}

/** Saves the unit weights are shown and typed in. */
export function updatePreferences(input: {
  weightUnit: WeightUnit;
}): Promise<User> {
  return apiRequest("/auth/me/preferences", {
    method: "PATCH",
    body: input,
    parse: parseUser,
  });
}
