import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

/**
 * Back within the app. A page opened from a link or a fresh tab has no in-app
 * history, so going back there would leave Squat; go to `fallback` instead.
 */
export function useGoBack(fallback: string): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    const state = window.history.state as { idx?: unknown } | null;
    if (typeof state?.idx === "number" && state.idx > 0) {
      navigate(-1);
    } else {
      navigate(fallback, { replace: true });
    }
  }, [fallback, navigate]);
}
