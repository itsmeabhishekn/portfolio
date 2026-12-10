import { useCallback, useEffect, useState } from "react";
import { playRestAlert } from "@/features/workouts/restAlert";

const TICK_MS = 200;
/** A rest that ended longer ago than this, e.g. while the phone slept, ends silently. */
const ALERT_GRACE_MS = 10_000;
const STORAGE_PREFIX = "squat:rest:";

interface TimerState {
  /** Wall-clock end while running; null while paused or idle. */
  endAt: number | null;
  pausedMs: number;
  totalMs: number;
}

const IDLE: TimerState = { endAt: null, pausedMs: 0, totalMs: 0 };

function readStored(key: string | null): TimerState {
  if (key === null) {
    return IDLE;
  }
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (raw === null) {
      return IDLE;
    }
    const parsed = JSON.parse(raw) as Partial<TimerState>;
    const state: TimerState = {
      endAt: typeof parsed.endAt === "number" ? parsed.endAt : null,
      pausedMs: typeof parsed.pausedMs === "number" ? parsed.pausedMs : 0,
      totalMs: typeof parsed.totalMs === "number" ? parsed.totalMs : 0,
    };
    if (state.endAt !== null && state.endAt <= Date.now()) {
      return IDLE;
    }
    return state;
  } catch {
    return IDLE;
  }
}

function writeStored(key: string | null, state: TimerState): void {
  if (key === null) {
    return;
  }
  try {
    if (state.totalMs <= 0) {
      localStorage.removeItem(STORAGE_PREFIX + key);
    } else {
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(state));
    }
  } catch {
    // Storage can be full or blocked; the timer still works for this page.
  }
}

/**
 * Rest countdown for one workout session. It survives a reload (keyed by
 * `storageKey`) and vibrates and beeps when the rest is over.
 */
export function useRestTimer(storageKey: string | null): {
  remainingMs: number;
  totalMs: number;
  running: boolean;
  visible: boolean;
  start: (seconds: number) => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
} {
  const [state, setState] = useState<TimerState>(() => readStored(storageKey));
  const [loadedKey, setLoadedKey] = useState(storageKey);
  const [now, setNow] = useState(() => Date.now());

  // Moving to another session swaps in that session's timer.
  if (loadedKey !== storageKey) {
    setLoadedKey(storageKey);
    setState(readStored(storageKey));
  }

  useEffect(() => {
    writeStored(storageKey, state);
  }, [state, storageKey]);

  useEffect(() => {
    const sync = () => setNow(Date.now());
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  const { endAt } = state;

  useEffect(() => {
    if (endAt === null) {
      return;
    }

    const id = window.setInterval(() => {
      const stamped = Date.now();
      setNow(stamped);
      if (stamped >= endAt) {
        window.clearInterval(id);
        if (stamped - endAt <= ALERT_GRACE_MS) {
          playRestAlert();
        }
        setState(IDLE);
      }
    }, TICK_MS);

    return () => window.clearInterval(id);
  }, [endAt]);

  const remainingMs =
    state.endAt === null ? state.pausedMs : Math.max(0, state.endAt - now);
  const running = state.endAt !== null && remainingMs > 0;
  const visible = state.totalMs > 0 && remainingMs > 0;

  const start = useCallback((seconds: number) => {
    const duration = Math.max(0, Math.round(seconds) * 1000);
    if (duration === 0) {
      setState(IDLE);
      return;
    }
    const stamped = Date.now();
    setNow(stamped);
    setState({ endAt: stamped + duration, pausedMs: 0, totalMs: duration });
  }, []);

  const pause = useCallback(() => {
    setState((current) =>
      current.endAt === null
        ? current
        : {
            ...current,
            endAt: null,
            pausedMs: Math.max(0, current.endAt - Date.now()),
          },
    );
  }, []);

  const resume = useCallback(() => {
    const stamped = Date.now();
    setNow(stamped);
    setState((current) =>
      current.endAt !== null || current.pausedMs <= 0
        ? current
        : { ...current, endAt: stamped + current.pausedMs, pausedMs: 0 },
    );
  }, []);

  const skip = useCallback(() => {
    setState(IDLE);
  }, []);

  return {
    remainingMs,
    totalMs: state.totalMs,
    running,
    visible,
    start,
    pause,
    resume,
    skip,
  };
}
