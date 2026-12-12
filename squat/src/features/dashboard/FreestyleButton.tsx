import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui";
import { paths } from "@/config/paths";
import { useToast } from "@/hooks/useToast";
import { api } from "@/services/api";

/** Starts a workout outside the program, with lifts picked along the way. */
export function FreestyleButton() {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const [pending, setPending] = useState(false);

  const start = async () => {
    if (pending) {
      return;
    }
    setPending(true);
    try {
      // Only one workout can be open; starting this one discards the other.
      const open = await api.sessions.getOpenSession();
      if (
        open !== null &&
        open.session.workoutId !== null &&
        !window.confirm(
          `${open.session.name} is still in progress. Start a freestyle workout instead? Sets logged there will be discarded.`,
        )
      ) {
        setPending(false);
        return;
      }
      const session = await api.sessions.startFreestyle();
      navigate(paths.workoutSession(session.id));
    } catch (caught: unknown) {
      pushToast(
        caught instanceof Error ? caught.message : "Couldn't start this workout.",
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
        void start();
      }}
    >
      {pending ? "Starting…" : "Freestyle workout"}
    </Button>
  );
}
