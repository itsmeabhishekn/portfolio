import { apiRequest } from "@/services/api/client";
import { parseHistoryList, parseProgressSummary } from "@/services/api/map";
import type { ProgressSummary, WorkoutHistoryItem } from "@/types/domain";

/** Completed sessions, newest first. */
export function listHistory(): Promise<readonly WorkoutHistoryItem[]> {
  return apiRequest("/progress/history", { parse: parseHistoryList });
}

export function getProgress(): Promise<ProgressSummary> {
  return apiRequest("/progress", { parse: parseProgressSummary });
}
