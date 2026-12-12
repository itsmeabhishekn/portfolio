import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui";
import { paths } from "@/config/paths";
import { useToast } from "@/hooks/useToast";
import { api } from "@/services/api";
import type { SessionDetail } from "@/services/api/map";

/** Reopens a finished workout. Show it only while the session `canResume`. */
export function ResumeWorkoutButton({
  sessionId,
  name,
  onResumed,
}: {
  sessionId: string;
  name: string;
  /** For the workout's own page, which is already where resuming leads. */
  onResumed?: (detail: SessionDetail) => void;
}) {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const [pending, setPending] = useState(false);

  const resume = async () => {
    if (pending) {
      return;
    }
    setPending(true);
    try {
      // Only one workout can be open; resuming this one discards the other.
      const open = await api.sessions.getOpenSession();
      if (
        open !== null &&
        open.session.id !== sessionId &&
        !window.confirm(
          `${open.session.name} is still in progress. Resume ${name} instead? Sets logged in the open workout will be discarded.`,
        )
      ) {
        setPending(false);
        return;
      }
      const detail = await api.sessions.resumeSession(sessionId);
      if (onResumed) {
        onResumed(detail);
      } else {
        navigate(paths.workoutSession(sessionId));
      }
    } catch (caught: unknown) {
      pushToast(
        caught instanceof Error ? caught.message : "Couldn't resume this workout.",
        "error",
      );
      setPending(false);
    }
  };

  return (
    <Button
      variant="secondary"
      fullWidth
      disabled={pending}
      onClick={() => {
        void resume();
      }}
    >
      {pending ? "Resuming…" : "Resume workout"}
    </Button>
  );
}
