"use client";

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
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
import { addDays, dayKey, monthStart } from "@htracker/lib/dates";
import { demoHabitBoard } from "@htracker/lib/demo-data";
import { isChecked, levelFromXp, rankForLevel, XP_PER_CHECK } from "@htracker/lib/stats";
import type { Checkin, Habit } from "@htracker/lib/types";
import { dueSummary } from "@htracker/lib/tasks";
import { useTasks } from "@htracker/lib/useTasks";
import { readView, saveView, subscribeView } from "@htracker/lib/view-pref";

const APP_PATH = "/htracker/";

type Status = "boot" | "setup" | "guest" | "blocked" | "ready" | "error";

export function HtrackerApp() {
  const supabase = useMemo(() => getSupabase(), []);
  const [status, setStatus] = useState<Status>(isConfigured ? "boot" : "setup");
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

  const [ownerId, setOwnerId] = useState<string | null>(null);

  // Last view (Habits or Tasks) is remembered per browser.
  const dashView = useSyncExternalStore(subscribeView, readView, () => "habits" as const);
  const taskBoard = useTasks({
    supabase,
    userId: ownerId,
    demo,
    today,
    guard: blockedByDemo,
    report: setMessage,
  });
  const loadTasks = taskBoard.load;

  // Ticks are saved one at a time, in the order they were made.
  const tickQueue = useRef<Promise<void>>(Promise.resolve());
  const ticksPending = useRef(0);
  const tickCount = useRef(0);

  const load = useCallback(
    async (userId: string) => {
      if (!supabase) return;
      const ticksAtStart = tickCount.current;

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

      // These rows may predate a tick made meanwhile; its own reload follows.
      if (ticksPending.current > 0 || tickCount.current !== ticksAtStart) return;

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

  // The session is shared with the other apps on this site (see lib/supabase/auth).
  const session = useAuthSession({
    supabase,
    enabled: !demo,
    onChange(event) {
      if (event.kind === "guest") {
        setOwnerId(null);
        setHabits([]);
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

  /** Shows the tick at once and saves it in the background, then reloads. */
  function toggle(habitId: string, day: string) {
    if (blockedByDemo()) return;
    if (!supabase || !session) return;
    const userId = session.user.id;
    const on = !isChecked(checkins, habitId, day);

    const show = (ticked: boolean) => {
      setCheckins((rows) => {
        const others = rows.filter((row) => row.habit_id !== habitId || row.day !== day);
        return ticked
          ? [...others, { habit_id: habitId, day, user_id: userId, created_at: new Date().toISOString() }]
          : others;
      });
      setXp((value) => Math.max(0, value + (ticked ? XP_PER_CHECK : -XP_PER_CHECK)));
    };
    show(on);

    tickCount.current += 1;
    ticksPending.current += 1;
    tickQueue.current = tickQueue.current.then(async () => {
      // Already ticked on another device or tab is fine: the row stays as it is.
      const { error } = on
        ? await supabase
            .from("checkins")
            .upsert(
              { habit_id: habitId, day, user_id: userId },
              { onConflict: "habit_id,day", ignoreDuplicates: true },
            )
        : await supabase.from("checkins").delete().eq("habit_id", habitId).eq("day", day);
      ticksPending.current -= 1;
      if (error) {
        setMessage(error.message);
        show(!on);
      } else if (ticksPending.current === 0) {
        await load(userId);
      }
    });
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

  const habitsLeft = view.habits.filter((habit) => !isChecked(view.checkins, habit.id, today)).length;
  const tasksDue = dueSummary(taskBoard.tasks, today);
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
          : "All habits done today";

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
            draft={draft}
            busy={busy}
            message={demo ? "" : message}
            onDraft={setDraft}
            onAdd={(event) => void addHabit(event)}
            onToggle={toggle}
            onReorder={(orderedIds) => void reorderHabits(orderedIds)}
            onRename={(habitId, name) => void renameHabit(habitId, name)}
            onDelete={(habitId) => void deleteHabit(habitId)}
          />
        ) : null}
      </main>
    </>
  );
}
