import { createContext } from "react";
import type { User } from "@/types/domain";

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  /** Why the last sign-in did not get through to Squat, if it did not. */
  problem: string | null;
  /** Leaves the page for Google; resolves only if that fails to start. */
  signIn: () => Promise<void>;
  signInDemo: () => Promise<void>;
  signOut: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
