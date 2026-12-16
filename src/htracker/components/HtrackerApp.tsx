"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppHeader, HeaderProgress } from "@/components/AppHeader";
import { DemoBanner } from "@/components/DemoBanner";
import { JOB_HUNT_CHALLENGE } from "@/data/apps";
import { DEMO_READ_ONLY_NOTICE, isDemoUrl, setDemoUrl, subscribeDemo } from "@/lib/demo";
import { signInWithGoogle, useAuthSession } from "@/lib/supabase/auth";
import { getSupabase } from "@/lib/supabase/client";
import { isConfigured } from "@/lib/supabase/config";
import { DueTasksPanel } from "@htracker/components/DueTasksPanel";
import { ForgeDashboard } from "@htracker/components/ForgeDashboard";
import { TaskBoard } from "@htracker/components/TaskBoard";
import { ViewSwitch } from "@htracker/components/ViewSwitch";
import { addDays, dayKey, habitDay, subscribeClock } from "@htracker/lib/dates";
import { demoHabitBoard } from "@htracker/lib/demo-data";
import {
  doneDelta,
  isRetryable,
  NO_MARKS,
  queueMark,
  readOutbox,
  settleMark,
  subscribeOutbox,
  withMark,
} from "@htracker/lib/outbox";
import { DEFAULT_SETTINGS } from "@htracker/lib/schedule";
import { snooze } from "@htracker/lib/snooze";
import {
  isOpen,
  levelFromXp,
  rankForLevel,
  STALLED_DAYS,
  statusOf,
  XP_PER_CHECK,
} from "@htracker/lib/stats";
import type { Checkin, CheckinStatus, Habit, HabitSettings } from "@htracker/lib/types";
import { dueSummary } from "@htracker/lib/tasks";
import { useTasks } from "@htracker/lib/useTasks";
import { readView, saveView, subscribeView } from "@htracker/lib/view-pref";

const APP_PATH = "/htracker/";
/** How often waiting check-ins are tried again while the page is open. */
const RETRY_MS = 15_000;

type Status = "boot" | "setup" | "guest" | "blocked" | "ready" | "error";

/** Enough history for a year-long streak. */
const HISTORY_DAYS = 372;
/** Supabase returns at most this many rows per request. */
const PAGE_ROWS = 1000;

async function fetchCheckins(supabase: SupabaseClient, userId: string, today: string) {
  const rows: Checkin[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("checkins")
      .select("*")
      .eq("user_id", userId)
      .gte("day", addDays(today, -HISTORY_DAYS))
      .lte("day", today)
      .order("day")
      .order("habit_id")
      .range(rows.length, rows.length + PAGE_ROWS - 1);
    if (error) return { data: rows, error };
    rows.push(...(data as Checkin[]).map((row) => ({ ...row, day: String(row.day).slice(0, 10) })));
    if (data.length < PAGE_ROWS) return { data: rows, error: null };
  }
}

export function HtrackerApp() {
  const supabase = useMemo(() => getSupabase(), []);
  const [status, setStatus] = useState<Status>(isConfigured ? "boot" : "setup");
  const [habits, setHabits] = useState<Habit[]>([]);
  const [paused, setPaused] = useState<Habit[]>([]);
  // As saved in Supabase; check-ins still waiting to be sent are laid over them.
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [xp, setXp] = useState(0);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  // Read-only demo (?demo=1): sample data instead of Supabase, writes refused.
  const demo = useSyncExternalStore(subscribeDemo, isDemoUrl, () => false);
  // Habits follow the owner's day, which ends at noon. The demo, like tasks, is
  // on the calendar day.
  const calendarDay = useSyncExternalStore(subscribeClock, dayKey, dayKey);
  const ownDay = useSyncExternalStore(subscribeClock, habitDay, habitDay);
  const today = demo ? calendarDay : ownDay;
  const demoBoard = useMemo(() => (demo ? demoHabitBoard(today) : null), [demo, today]);
  const shownStatus: Status = demo ? "ready" : status;

  function startDemo() {
    setMessage("");
    setDemoUrl(true);
  }

  function exitDemo() {
    // The auth effect re-subscribes and puts the signed-in board back.
    setMessage("");
    setDemoUrl(false);
  }

  /** True (and explains why) when a write must be refused in demo mode. */
  function blockedByDemo() {
    if (demo) setMessage(DEMO_READ_ONLY_NOTICE);
    return demo;
  }

  const [ownerId, setOwnerId] = useState<string | null>(null);

  const pending = useSyncExternalStore(
    subscribeOutbox,
    () => readOutbox(ownerId),
    () => NO_MARKS,
  );
  const [syncStalled, setSyncStalled] = useState(false);
  const board = useMemo(() => {
    let rows = checkins;
    let total = xp;
    for (const row of pending) {
      total += doneDelta(rows, row) * XP_PER_CHECK;
      rows = withMark(rows, ownerId ?? "", row);
    }
    return { habits, checkins: rows, xp: Math.max(0, total) };
  }, [checkins, habits, ownerId, pending, xp]);
  const view = demoBoard ?? board;

  // Last view (Habits or Tasks) is remembered per browser.
  const dashView = useSyncExternalStore(subscribeView, readView, () => "habits" as const);
  const taskBoard = useTasks({
    supabase,
    userId: ownerId,
    demo,
    today: calendarDay,
    guard: blockedByDemo,
    report: setMessage,
  });
  const loadTasks = taskBoard.load;

  const flushing = useRef(false);
  const savedCount = useRef(0);
  const loadError = useRef("");

  const load = useCallback(
    async (userId: string) => {
      if (!supabase) return;
      const savedAtStart = savedCount.current;

      const [
        { data: habitRows, error: habitError },
        { data: checkinRows, error: checkinError },
        { count, error: countError },
      ] = await Promise.all([
        supabase
          .from("habits")
          .select("*")
          .eq("user_id", userId)
          .order("sort_order", { ascending: true }),
        fetchCheckins(supabase, userId, today),
        supabase
          .from("checkins")
          .select("habit_id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("status", "done"),
      ]);

      // These rows may predate a check-in saved meanwhile; its own reload follows.
      if (savedCount.current !== savedAtStart) return;

      if (habitError || checkinError || countError) {
        loadError.current =
          habitError?.message || checkinError?.message || countError?.message || "Could not load.";
        setMessage(loadError.current);
        // A board that is already up stays usable when only a refresh fails.
        setStatus((cur) => (cur === "ready" ? cur : "error"));
        return;
      }

      setMessage((cur) => (cur === loadError.current ? "" : cur));
      const rows = (habitRows ?? []).map((row) => ({ ...DEFAULT_SETTINGS, ...row }) as Habit);
      setHabits(rows.filter((habit) => !habit.archived));
      setPaused(rows.filter((habit) => habit.archived));
      setCheckins(checkinRows);
      setXp((count ?? 0) * XP_PER_CHECK);
      setStatus("ready");
    },
    [supabase, today],
  );

  // The session is shared with the other apps on this site (see lib/supabase/auth).
  const session = useAuthSession({
    supabase,
    enabled: !demo,
    onChange(event) {
      if (event.kind === "guest") {
        setOwnerId(null);
        setHabits([]);
        setPaused([]);
        setCheckins([]);
        setXp(0);
        setStatus("guest");
        return;
      }
      if (event.kind === "blocked") {
        setOwnerId(null);
        setStatus("blocked");
        return;
      }
      const uid = event.session.user.id;
      setOwnerId(uid);
      void load(uid);
      void loadTasks(uid);
    },
  });

  async function signIn() {
    if (!supabase) return;
    setBusy(true);
    const error = await signInWithGoogle(supabase, APP_PATH);
    if (error) {
      setMessage(error);
      setStatus("error");
      setBusy(false);
    }
  }

  async function signOut() {
    if (demo) {
      exitDemo();
      return;
    }
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  async function addHabit(event: FormEvent) {
    event.preventDefault();
    if (blockedByDemo()) return;
    if (!supabase || !session) return;
    const name = draft.trim();
    if (!name) return;

    setBusy(true);
    const { error } = await supabase.from("habits").insert({
      user_id: session.user.id,
      name,
      sort_order: [...habits, ...paused].reduce((max, habit) => Math.max(max, habit.sort_order + 1), 0),
    });
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setDraft("");
    await load(session.user.id);
  }

  /** Shows the change at once, keeps it on this device, and saves it in the background. */
  function mark(habitId: string, day: string, status: CheckinStatus | null) {
    if (blockedByDemo()) return;
    if (!ownerId) return;
    queueMark(ownerId, { habitId, day, status });
    void flush(ownerId);
  }

  /**
   * Sends waiting check-ins one at a time, oldest first, then reloads. Stops at
   * the first one the network refuses; the effect below tries again later.
   */
  async function flush(userId: string) {
    if (!supabase || flushing.current) return;
    flushing.current = true;
    let saved = false;
    try {
      for (let next = readOutbox(userId)[0]; next; next = readOutbox(userId)[0]) {
        // Without this user's session the write would fail, or a delete quietly do nothing.
        const { data } = await supabase.auth.getSession();
        if (data.session?.user.id !== userId) {
          setSyncStalled(true);
          break;
        }

        const sent = next;
        const table = supabase.from("checkins");
        const { error, status } = sent.status
          ? await table.upsert(
              { habit_id: sent.habitId, day: sent.day, user_id: userId, status: sent.status },
              { onConflict: "habit_id,day" },
            )
          : await table.delete().eq("habit_id", sent.habitId).eq("day", sent.day);

        if (error && isRetryable(status)) {
          setSyncStalled(true);
          break;
        }
        setSyncStalled(false);
        if (error) {
          // Refused for good, so waiting will not help: undo it and say why.
          settleMark(userId, sent);
          setMessage(`A check-in was not saved: ${error.message}`);
          continue;
        }
        saved = true;
        savedCount.current += 1;
        setCheckins((rows) => withMark(rows, userId, sent));
        settleMark(userId, sent);
      }
    } finally {
      flushing.current = false;
    }
    if (saved) await load(userId);
  }

  const retry = useEffectEvent(() => {
    if (ownerId && !demo) void flush(ownerId);
  });
  const hasPending = !demo && pending.length > 0;

  useEffect(() => {
    if (!hasPending) return;
    // Covers check-ins left over from an earlier visit.
    retry();
    const timer = window.setInterval(() => retry(), RETRY_MS);
    const onBack = () => retry();
    window.addEventListener("online", onBack);
    document.addEventListener("visibilitychange", onBack);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [hasPending]);

  /** Takes a habit off the board without losing its history, or puts it back. */
  async function pauseHabit(habitId: string, archived: boolean) {
    if (blockedByDemo()) return;
    if (!supabase || !session) return;

    setBusy(true);
    const { error } = await supabase
      .from("habits")
      .update({ archived })
      .eq("id", habitId)
      .eq("user_id", session.user.id);
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    // Back for a fresh start: no "not done in a week" prompt on day one.
    if (!archived) snooze(habitId, addDays(today, STALLED_DAYS));
    await load(session.user.id);
  }

  async function reorderHabits(orderedIds: string[]) {
    if (blockedByDemo()) return;
    if (!supabase || !session) return;
    const byId = new Map(habits.map((habit) => [habit.id, habit]));
    const next = orderedIds
      .map((id, index) => {
        const habit = byId.get(id);
        return habit ? { ...habit, sort_order: index } : null;
      })
      .filter((habit): habit is Habit => habit !== null);
    const changed = next.filter(
      (habit) => byId.get(habit.id)?.sort_order !== habit.sort_order,
    );

    setHabits(next);
    if (changed.length === 0) return;

    setBusy(true);
    const results = await Promise.all(
      changed.map((habit) =>
        supabase
          .from("habits")
          .update({ sort_order: habit.sort_order })
          .eq("id", habit.id)
          .eq("user_id", session.user.id),
      ),
    );
    setBusy(false);
    const failed = results.find((result) => result.error);
    if (failed?.error) {
      setMessage(failed.error.message);
      await load(session.user.id);
    }
  }

  /** Resolves to what went wrong, or null once saved. */
  async function saveHabit(habitId: string, settings: HabitSettings): Promise<string | null> {
    if (demo) return DEMO_READ_ONLY_NOTICE;
    if (!supabase || !session) return "Sign in again to save.";

    setBusy(true);
    const { error } = await supabase
      .from("habits")
      .update(settings)
      .eq("id", habitId)
      .eq("user_id", session.user.id);
    setBusy(false);
    if (error) return error.message;
    // A changed habit gets a fresh start before it is questioned again.
    snooze(habitId, addDays(today, STALLED_DAYS));
    setHabits((rows) => rows.map((row) => (row.id === habitId ? { ...row, ...settings } : row)));
    return null;
  }

  async function deleteHabit(habitId: string) {
    if (blockedByDemo()) return;
    if (!supabase || !session) return;

    setBusy(true);
    const { error } = await supabase
      .from("habits")
      .delete()
      .eq("id", habitId)
      .eq("user_id", session.user.id);
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    await load(session.user.id);
  }

  const boardShown = shownStatus === "ready" && Boolean(demo || session?.user.email);

  const habitsLeft = view.habits.filter((habit) => isOpen(habit, view.checkins, today)).length;
  const tasksDue = dueSummary(taskBoard.tasks, calendarDay);
  const level = levelFromXp(view.xp);
  const title = !boardShown
    ? "Habit Logs"
    : dashView === "tasks"
      ? tasksDue.count > 0
        ? `${tasksDue.count} task${tasksDue.count === 1 ? "" : "s"} due`
        : "No tasks due"
      : view.habits.length === 0
        ? "Add your first habit"
        : habitsLeft > 0
          ? `${habitsLeft} habit${habitsLeft === 1 ? "" : "s"} left today`
          : view.habits.every((habit) => {
              const status = statusOf(view.checkins, habit.id, today);
              return status === "done" || (status === null && !isOpen(habit, view.checkins, today));
            })
            ? "All habits done today"
            : "Nothing left for today";

  return (
    <>
      <AppHeader
        current="htracker"
        demo={demo}
        challenge={JOB_HUNT_CHALLENGE}
        title={title}
        progress={
          boardShown ? (
            <HeaderProgress
              label={`Level ${level.level}, ${rankForLevel(level.level)}`}
              note={`${level.into} of ${level.need} XP`}
              value={level.into}
              max={level.need}
            />
          ) : null
        }
        tools={
          boardShown ? (
            <>
              <ViewSwitch
                view={dashView}
                onView={saveView}
                taskBadge={tasksDue}
              />
              {/* The demo banner already has Exit demo. */}
              {demo ? null : (
                <button
                  className="app-tool is-plain app-tool-end"
                  type="button"
                  title={`Signed in as ${session?.user.email}`}
                  onClick={() => void signOut()}
                >
                  Sign out
                </button>
              )}
            </>
          ) : null
        }
      />
      <main className="htr-page">
        {shownStatus === "boot" ? <p className="htr-meta">Loading the board…</p> : null}

        {shownStatus === "setup" ? (
          <section className="htr-gate">
            <h2>Supabase keys are missing</h2>
            <p>
              Copy <code>.env.example</code> to <code>.env.local</code>, paste your
              project URL and anon key, then restart <code>npm run dev</code>.
            </p>
            <button className="htr-btn htr-btn-ghost" type="button" onClick={startDemo}>
              Explore the demo
            </button>
          </section>
        ) : null}

        {shownStatus === "guest" ? (
          <section className="htr-gate">
            <h2>Sign in</h2>
            <p>Sign in with the Google account on the allowlist.</p>
            <div className="htr-gate-actions">
              <button className="htr-btn" type="button" onClick={() => void signIn()} disabled={busy}>
                Continue with Google
              </button>
              <button className="htr-btn htr-btn-ghost" type="button" onClick={startDemo}>
                Explore the demo
              </button>
            </div>
          </section>
        ) : null}

        {shownStatus === "blocked" ? (
          <section className="htr-gate">
            <h2>This account is not allowed</h2>
            <p>
              Signed in as {session?.user.email}. Add that address to the allowlist,
              or switch Google accounts.
            </p>
            <button className="htr-btn htr-btn-ghost" type="button" onClick={() => void signOut()}>
              Sign out
            </button>
          </section>
        ) : null}

        {shownStatus === "error" ? (
          <section className="htr-gate">
            <h2>The board failed to load</h2>
            <p>{message || "Check the browser console and your Supabase SQL."}</p>
            <button className="htr-btn htr-btn-ghost" type="button" onClick={() => void signOut()}>
              Sign out
            </button>
          </section>
        ) : null}

        {shownStatus === "ready" && demo ? (
          <DemoBanner
            notice={message}
            onDismissNotice={() => setMessage("")}
            onExit={exitDemo}
          />
        ) : null}

        {boardShown ? (
          <ForgeDashboard
            view={dashView}
            tasksView={
              taskBoard.loaded ? (
                <TaskBoard
                  today={calendarDay}
                  lists={taskBoard.lists}
                  tasks={taskBoard.tasks}
                  actions={taskBoard.actions}
                />
              ) : (
                <p className="htr-meta htr-tasks-loading">Loading tasks…</p>
              )
            }
            duePanel={
              taskBoard.loaded ? (
                <DueTasksPanel
                  today={calendarDay}
                  lists={taskBoard.lists}
                  tasks={taskBoard.tasks}
                  actions={taskBoard.actions}
                  onOpenTasks={() => saveView("tasks")}
                />
              ) : null
            }
            today={today}
            calendarDay={calendarDay}
            habits={view.habits}
            paused={demo ? [] : paused}
            waiting={!demo && syncStalled ? pending.length : 0}
            checkins={view.checkins}
            draft={draft}
            busy={busy}
            message={demo ? "" : message}
            onDraft={setDraft}
            onAdd={(event) => void addHabit(event)}
            onMark={mark}
            onPause={(habitId, archived) => void pauseHabit(habitId, archived)}
            onReorder={(orderedIds) => void reorderHabits(orderedIds)}
            onSave={saveHabit}
            onDelete={(habitId) => void deleteHabit(habitId)}
          />
        ) : null}
      </main>
    </>
  );
}
