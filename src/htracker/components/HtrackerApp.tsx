"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { AppsBar } from "@/components/AppsBar";
import { DemoBanner } from "@/components/DemoBanner";
import { FOCUS_QUOTE } from "@/data/apps";
import { DEMO_READ_ONLY_NOTICE, isDemoUrl, setDemoUrl, subscribeDemo } from "@/lib/demo";
import { DueTasksPanel } from "@htracker/components/DueTasksPanel";
import { ForgeDashboard } from "@htracker/components/ForgeDashboard";
import { TaskBoard } from "@htracker/components/TaskBoard";
import { ViewSwitch } from "@htracker/components/ViewSwitch";
import { allowedEmail, htrackerRedirectUrl, isConfigured } from "@htracker/lib/config";
import { addDays, dayKey, monthStart } from "@htracker/lib/dates";
import { demoHabitBoard } from "@htracker/lib/demo-data";
import { XP_PER_CHECK } from "@htracker/lib/stats";
import { getSupabase } from "@htracker/lib/supabase";
import type { Checkin, Habit } from "@htracker/lib/types";
import { dueSummary } from "@htracker/lib/tasks";
import { useTasks } from "@htracker/lib/useTasks";
import { readView, saveView, subscribeView } from "@htracker/lib/view-pref";

type Status = "boot" | "setup" | "guest" | "blocked" | "ready" | "error";

export function HtrackerApp() {
  const supabase = useMemo(() => getSupabase(), []);
  const [status, setStatus] = useState<Status>(isConfigured ? "boot" : "setup");
  const [session, setSession] = useState<Session | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [xp, setXp] = useState(0);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const today = dayKey();

  // Read-only demo (?demo=1): sample data instead of Supabase, writes refused.
  const demo = useSyncExternalStore(subscribeDemo, isDemoUrl, () => false);
  const demoBoard = useMemo(() => (demo ? demoHabitBoard(today) : null), [demo, today]);
  const view = demoBoard ?? { habits, checkins, xp };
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

  // Last view (Habits or Tasks) is remembered per browser.
  const dashView = useSyncExternalStore(subscribeView, readView, () => "habits" as const);
  const taskBoard = useTasks({
    supabase,
    userId: session?.user.id ?? null,
    demo,
    today,
    guard: blockedByDemo,
    report: setMessage,
  });
  const loadTasks = taskBoard.load;

  const load = useCallback(
    async (userId: string) => {
      if (!supabase) return;

      const from = [addDays(today, -41), monthStart(today)].sort()[0];
      const [
        { data: habitRows, error: habitError },
        { data: checkinRows, error: checkinError },
        { count, error: countError },
      ] = await Promise.all([
        supabase
          .from("habits")
          .select("*")
          .eq("user_id", userId)
          .eq("archived", false)
          .order("sort_order", { ascending: true }),
        supabase
          .from("checkins")
          .select("*")
          .eq("user_id", userId)
          .gte("day", from)
          .lte("day", today),
        supabase
          .from("checkins")
          .select("habit_id", { count: "exact", head: true })
          .eq("user_id", userId),
      ]);

      if (habitError || checkinError || countError) {
        setMessage(
          habitError?.message ??
            checkinError?.message ??
            countError?.message ??
            "Could not load.",
        );
        setStatus("error");
        return;
      }

      setHabits((habitRows ?? []) as Habit[]);
      setCheckins(
        ((checkinRows ?? []) as Checkin[]).map((row) => ({
          ...row,
          day: String(row.day).slice(0, 10),
        })),
      );
      setXp((count ?? 0) * XP_PER_CHECK);
      setStatus("ready");
    },
    [supabase, today],
  );

  useEffect(() => {
    if (demo) return;

    // No client means no keys, and the initial status is already "setup".
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      const email = next?.user.email?.toLowerCase() ?? "";
      if (!next) {
        setHabits([]);
        setCheckins([]);
        setXp(0);
        setStatus("guest");
        return;
      }
      if (allowedEmail && email !== allowedEmail) {
        setStatus("blocked");
        return;
      }
      void load(next.user.id);
      void loadTasks(next.user.id);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [demo, load, loadTasks, supabase]);

  async function signIn() {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: htrackerRedirectUrl(),
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setMessage(error.message);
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
      sort_order: habits.reduce((max, habit) => Math.max(max, habit.sort_order + 1), 0),
    });
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setDraft("");
    await load(session.user.id);
  }

  async function toggle(habitId: string, day: string) {
    if (blockedByDemo()) return;
    if (!supabase || !session) return;
    const existing = checkins.find(
      (row) => row.habit_id === habitId && row.day === day,
    );

    if (existing) {
      const { error } = await supabase
        .from("checkins")
        .delete()
        .eq("habit_id", habitId)
        .eq("day", day);
      if (error) {
        setMessage(error.message);
        return;
      }
    } else {
      const { error } = await supabase.from("checkins").insert({
        habit_id: habitId,
        day,
        user_id: session.user.id,
      });
      if (error) {
        setMessage(error.message);
        return;
      }
    }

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

  async function renameHabit(habitId: string, name: string) {
    if (blockedByDemo()) return;
    if (!supabase || !session) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    setBusy(true);
    const { error } = await supabase
      .from("habits")
      .update({ name: trimmed })
      .eq("id", habitId)
      .eq("user_id", session.user.id);
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setHabits((rows) =>
      rows.map((row) => (row.id === habitId ? { ...row, name: trimmed } : row)),
    );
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

  return (
    <>
      <AppsBar
        current="htracker"
        quote={FOCUS_QUOTE}
        tools={
          boardShown ? (
            <>
              <ViewSwitch
                view={dashView}
                onView={saveView}
                taskBadge={dueSummary(taskBoard.tasks, today)}
              />
              {/* The demo banner already has Exit demo. */}
              {demo ? null : (
                <button
                  className="htr-signout"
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
            <p className="htr-kicker">Habit Logs</p>
            <h1>Supabase keys are missing</h1>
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
            <p className="htr-kicker">Habit Logs</p>
            <h1>Continue your run</h1>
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
            <p className="htr-kicker">Locked</p>
            <h1>This account is not allowed</h1>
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
            <p className="htr-kicker">Error</p>
            <h1>The board failed to load</h1>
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
                  today={today}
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
                  today={today}
                  lists={taskBoard.lists}
                  tasks={taskBoard.tasks}
                  actions={taskBoard.actions}
                  onOpenTasks={() => saveView("tasks")}
                />
              ) : null
            }
            today={today}
            habits={view.habits}
            checkins={view.checkins}
            xp={view.xp}
            draft={draft}
            busy={busy}
            message={demo ? "" : message}
            onDraft={setDraft}
            onAdd={(event) => void addHabit(event)}
            onToggle={(habitId, day) => void toggle(habitId, day)}
            onReorder={(orderedIds) => void reorderHabits(orderedIds)}
            onRename={(habitId, name) => void renameHabit(habitId, name)}
            onDelete={(habitId) => void deleteHabit(habitId)}
          />
        ) : null}
      </main>
    </>
  );
}
