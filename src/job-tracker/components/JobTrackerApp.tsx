"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";
import { Play, Settings } from "lucide-react";
import { AppHeader, HeaderProgress } from "@/components/AppHeader";
import { DemoBanner } from "@/components/DemoBanner";
import { JOB_HUNT_CHALLENGE } from "@/data/apps";
import { DEMO_READ_ONLY_NOTICE, isDemoUrl, setDemoUrl, subscribeDemo } from "@/lib/demo";
import { signInWithGoogle, useAuthSession } from "@/lib/supabase/auth";
import { getSupabase } from "@/lib/supabase/client";
import { isConfigured } from "@/lib/supabase/config";
import { dayKey } from "@htracker/lib/dates";
import { CrawlDialog } from "@job-tracker/components/CrawlDialog";
import { JobBoard } from "@job-tracker/components/JobBoard";
import { JobDrawer } from "@job-tracker/components/JobDrawer";
import { JobTable } from "@job-tracker/components/JobTable";
import { ProfileSettings } from "@job-tracker/components/ProfileSettings";
import { ReadyToSend } from "@job-tracker/components/ReadyToSend";
import { SummaryBar } from "@job-tracker/components/SummaryBar";
import { Toolbar, type View } from "@job-tracker/components/Toolbar";
import { UnfitDialog } from "@job-tracker/components/UnfitDialog";
import { UnfitList } from "@job-tracker/components/UnfitList";
import { DAILY_APPLY_GOAL, downloadCsv, filterJobs, summarize, type Filters } from "@job-tracker/lib/board";
import { buildDrafts, type DraftEdit } from "@job-tracker/lib/drafts";
import { salaryLine } from "@job-tracker/lib/salary";
import { demoJobDetails, demoJobs, demoProfile, demoRuns } from "@job-tracker/lib/demo-data";
import {
  APPLICATION_EMAIL_COLUMNS,
  JOB_LIST_COLUMNS,
  type ApplicationEmail,
  type CrawlRun,
  type Job,
  type JobStatus,
  type Profile,
} from "@job-tracker/lib/types";

const APP_PATH = "/job-tracker/";

type Status = "boot" | "setup" | "guest" | "blocked" | "ready" | "error";

/** Posts that may hold an address: "@", "[at]", "(at)". Postgres regex. */
const HAS_ADDRESS = "@|[[({] *at *[])}]";

/** The function's own explanation, when it sent one. */
async function functionError(error: Error, notDeployed: string): Promise<string> {
  if (error instanceof FunctionsFetchError) return notDeployed;
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null);
    if (body?.error) return body.error;
  }
  return error.message;
}

const RUN_COLUMNS =
  "id, trigger, status, requested_at, started_at, finished_at, jobs_found, jobs_new, source_stats, errors, run_url";

export function JobTrackerApp() {
  const supabase = useMemo(() => getSupabase(), []);
  const [status, setStatus] = useState<Status>(isConfigured && supabase ? "boot" : "setup");
  const [userId, setUserId] = useState<string | null>(null);
  const [liveJobs, setJobs] = useState<Job[]>([]);
  const [liveProfile, setProfile] = useState<Profile | null>(null);
  const [liveRuns, setRuns] = useState<CrawlRun[]>([]);
  const [liveEmails, setEmails] = useState<ApplicationEmail[]>([]);
  /** Text of the open posts that mention an address, by job id. */
  const [livePosts, setPosts] = useState<Map<string, string>>(new Map());
  /** Why the "Ready to send" tab has no data; the board works without it. */
  const [emailError, setEmailError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<View>("board");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** The job whose "not a fit" form is open. */
  const [unfitId, setUnfitId] = useState<string | null>(null);
  const [crawlOpen, setCrawlOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [today, setToday] = useState(() => dayKey());
  const [now, setNow] = useState(() => Date.now());
  const [filters, setFilters] = useState<Filters>({
    search: "",
    status: "all",
    source: "",
    location: "",
    country: "",
    minScore: 55,
    postedWithin: 3,
    focus: null,
    showClosed: false,
  });
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const minScoreSet = useRef(false);
  /** Email saves run one after another, so an edit cannot land after "Send" and undo it. */
  const emailSaves = useRef<Promise<unknown>>(Promise.resolve());

  // Read-only demo (?demo=1): bundled sample board instead of Supabase.
  const demo = useSyncExternalStore(subscribeDemo, isDemoUrl, () => false);
  const demoBoard = useMemo(
    () => (demo ? { jobs: demoJobs(today), profile: demoProfile(), runs: demoRuns(today) } : null),
    [demo, today],
  );
  const jobs = demoBoard?.jobs ?? liveJobs;
  const profile = demoBoard?.profile ?? liveProfile;
  const runs = demoBoard?.runs ?? liveRuns;
  const emails = useMemo(() => (demo ? [] : liveEmails), [demo, liveEmails]);
  const posts = useMemo(
    () => (demoBoard ? new Map(demoBoard.jobs.map((job) => [job.id, demoJobDetails(job).description])) : livePosts),
    [demoBoard, livePosts],
  );
  const shownStatus: Status = demo ? "ready" : status;

  function startDemo() {
    setMessage("");
    setDemoUrl(true);
  }

  function exitDemo() {
    setMessage("");
    setSelectedId(null);
    setUnfitId(null);
    setSettingsOpen(false);
    setDemoUrl(false);
  }

  /** True (and explains why) when a write must be refused in demo mode. */
  function blockedByDemo() {
    if (demo) setMessage(DEMO_READ_ONLY_NOTICE);
    return demo;
  }

  const load = useCallback(
    async (uid: string) => {
      if (!supabase) return;
      const [jobsResult, profileResult, runsResult, emailsResult, postsResult] = await Promise.all([
        supabase.from("jobs").select(JOB_LIST_COLUMNS).eq("user_id", uid).order("first_seen_at", { ascending: false }).limit(2000),
        supabase.from("job_profile").select("*").eq("user_id", uid).maybeSingle(),
        supabase.from("crawl_runs").select(RUN_COLUMNS).eq("user_id", uid).order("requested_at", { ascending: false }).limit(5),
        supabase.from("application_emails").select(APPLICATION_EMAIL_COLUMNS).eq("user_id", uid).order("updated_at", { ascending: false }).limit(1000),
        supabase
          .from("jobs")
          .select("id, description")
          .eq("user_id", uid)
          .in("status", ["new", "shortlisted"])
          .filter("description", "imatch", HAS_ADDRESS)
          .limit(500),
      ]);
      const error = jobsResult.error ?? profileResult.error ?? runsResult.error;
      if (error) {
        setMessage(error.message);
        setStatus("error");
        return;
      }

      let nextProfile = profileResult.data as Profile | null;
      if (!nextProfile) {
        // First visit: the column defaults in the migration are the starting profile.
        // Auth can fire twice on sign-in, so two loads may race here: insert-if-missing,
        // then read whichever row won.
        const created = await supabase
          .from("job_profile")
          .upsert({ user_id: uid }, { onConflict: "user_id", ignoreDuplicates: true });
        const reread = created.error
          ? created
          : await supabase.from("job_profile").select("*").eq("user_id", uid).single();
        if (reread.error) {
          setMessage(reread.error.message);
          setStatus("error");
          return;
        }
        nextProfile = (reread as { data: Profile }).data;
      }

      setJobs((jobsResult.data ?? []) as unknown as Job[]);
      setRuns((runsResult.data ?? []) as CrawlRun[]);
      setProfile(nextProfile);
      setEmails((emailsResult.data ?? []) as ApplicationEmail[]);
      setPosts(new Map((postsResult.data ?? []).map((row) => [row.id as string, (row.description as string | null) ?? ""])));
      setEmailError((emailsResult.error ?? postsResult.error)?.message ?? "");
      if (!minScoreSet.current) {
        // Start the score filter at your profile's threshold (40 by default).
        minScoreSet.current = true;
        setFilters((f) => ({ ...f, minScore: nextProfile.min_score }));
      }
      setStatus("ready");
    },
    [supabase],
  );

  const scheduleReload = useCallback(() => {
    if (!userId) return;
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(() => void load(userId), 800);
  }, [load, userId]);

  // The session is shared with the other apps on this site (see lib/supabase/auth).
  const session = useAuthSession({
    supabase,
    enabled: !demo,
    onChange(event) {
      if (event.kind === "guest") {
        setUserId(null);
        setJobs([]);
        setStatus("guest");
        return;
      }
      if (event.kind === "blocked") {
        setUserId(null);
        setStatus("blocked");
        return;
      }
      setUserId(event.session.user.id);
      void load(event.session.user.id);
    },
  });

  // Live updates: new jobs from the crawler and crawl run progress.
  useEffect(() => {
    if (!supabase || !userId) return;
    const channel = supabase
      .channel(`job-tracker-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs", filter: `user_id=eq.${userId}` }, () => scheduleReload())
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "application_emails", filter: `user_id=eq.${userId}` },
        () => scheduleReload(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "crawl_runs", filter: `user_id=eq.${userId}` },
        (payload) => {
          const run = payload.new as CrawlRun;
          if (!run?.id) return;
          setRuns((current) => [run, ...current.filter((r) => r.id !== run.id)].sort((a, b) => b.requested_at.localeCompare(a.requested_at)).slice(0, 5));
          if (run.status !== "queued" && run.status !== "running") scheduleReload();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [scheduleReload, supabase, userId]);

  // Keep "x min ago" and "today" current.
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      setToday(dayKey());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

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
    await supabase?.auth.signOut();
  }

  async function updateJob(id: string, patch: Partial<
      Pick<Job, "status" | "notes" | "follow_up_date" | "applied_date" | "unfit_reasons" | "unfit_comment" | "unfit_auto">
    >) {
    if (blockedByDemo()) return false;
    if (!supabase) return false;
    const before = jobs.find((job) => job.id === id);
    if (!before) return false;
    setJobs((current) => current.map((job) => (job.id === id ? { ...job, ...patch } : job)));
    const { data, error } = await supabase.from("jobs").update(patch).eq("id", id).select(JOB_LIST_COLUMNS).single();
    if (error) {
      setJobs((current) => current.map((job) => (job.id === id ? before : job)));
      setMessage(`Could not save: ${error.message}`);
      return false;
    }
    // The server stamps applied_date when a job first moves to Applied.
    setJobs((current) => current.map((job) => (job.id === id ? (data as unknown as Job) : job)));
    return true;
  }

  function moveJob(id: string, next: JobStatus) {
    const job = jobs.find((j) => j.id === id);
    if (!job || job.status === next) return;
    // Ask why first; the form saves the status together with the reason.
    if (next === "not_interested") setUnfitId(id);
    else void updateJob(id, { status: next });
  }

  async function saveProfile(patch: Partial<Profile>, done = "Settings saved. Search changes apply from the next crawl.") {
    if (blockedByDemo()) return false;
    if (!supabase || !userId) return false;
    const { data, error } = await supabase.from("job_profile").update(patch).eq("user_id", userId).select("*").single();
    if (error) {
      setMessage(`Could not save settings: ${error.message}`);
      return false;
    }
    setProfile(data as Profile);
    if (patch.min_score !== undefined) setFilters((f) => ({ ...f, minScore: patch.min_score! }));
    setMessage(done);
    return true;
  }

  /** Save drafts as edited, skipped or approved (queued), in the order given. */
  function saveEmails(rows: (DraftEdit & { jobId: string })[], next: "draft" | "skipped" | "queued") {
    const save = async () => {
      if (blockedByDemo() || !supabase || !userId) return false;
      const { data, error } = await supabase
        .from("application_emails")
        .upsert(
          rows.map(({ jobId, to, source, subject, body, resume }, index) => ({
            user_id: userId,
            job_id: jobId,
            to_email: to.trim(),
            email_source: source,
            subject: subject.trim(),
            body: body.trim(),
            resume,
            status: next,
            // The sender takes the oldest first.
            queued_at: next === "queued" ? new Date(Date.now() + index).toISOString() : null,
            error: null,
          })),
          { onConflict: "job_id" },
        )
        .select(APPLICATION_EMAIL_COLUMNS);
      if (error) {
        setMessage(`Could not save the email: ${error.message}`);
        return false;
      }
      const saved = data as ApplicationEmail[];
      setEmails((current) => [...saved, ...current.filter((row) => !saved.some((s) => s.id === row.id))]);
      return true;
    };
    const result = emailSaves.current.then(save);
    emailSaves.current = result.catch(() => undefined);
    return result;
  }

  async function sendTestEmail({ subject, body, resume }: DraftEdit) {
    if (blockedByDemo() || !supabase) return;
    setMessage("Sending a test to your own inbox…");
    const { data, error } = await supabase.functions.invoke("send-applications", { method: "POST", body: { test: { subject, body, resume } } });
    setMessage(
      error
        ? `Test not sent: ${await functionError(error, "the sender is not deployed yet (README, Application emails).")}`
        : `Test sent to ${data.sent_to}. Check that it is in the inbox, not in spam, and that the resume opens.`,
    );
  }

  async function runCrawl(days: number) {
    if (blockedByDemo()) return;
    if (!supabase) return;
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.functions.invoke("job-crawl-trigger", { method: "POST", body: { days } });
    setBusy(false);
    if (error) {
      setMessage(
        await functionError(
          error,
          "The crawl trigger is not deployed yet (README step 4). Until then, run the crawler locally: cd job-crawler && npm run crawl:local",
        ),
      );
      return;
    }
    setMessage(data?.run_id ? "Crawl queued. The board updates as jobs arrive." : "Crawl requested.");
    if (userId) void load(userId);
  }

  const latestFinished = runs.find((run) => run.status === "succeeded" || run.status === "partial") ?? null;
  const unfitJobs = useMemo(() => jobs.filter((job) => job.status === "not_interested"), [jobs]);
  // Everything still in play; "not a fit" has its own view.
  const openJobs = useMemo(() => jobs.filter((job) => job.status !== "not_interested"), [jobs]);
  const salary = profile ? salaryLine(profile) : "";
  const drafts = useMemo(
    () => buildDrafts(jobs, posts, emails, { minScore: profile?.min_score ?? 0, today, now, salary }),
    [jobs, posts, emails, profile?.min_score, today, now, salary],
  );
  const visible = useMemo(
    () =>
      view === "unfit"
        ? filterJobs(unfitJobs, { ...filters, focus: null }, today, true)
        : view === "ready"
          ? drafts.map((draft) => draft.job)
          : filterJobs(openJobs, filters, today, view === "board"),
    [openJobs, unfitJobs, drafts, filters, today, view],
  );
  const hiddenByScore = useMemo(
    () => (view === "unfit" || view === "ready" ? 0 : filterJobs(openJobs, { ...filters, minScore: 0 }, today, view === "board").length - visible.length),
    [openJobs, filters, today, view, visible.length],
  );
  const hiddenByAge = useMemo(
    () => (view === "unfit" || view === "ready" ? 0 : filterJobs(openJobs, { ...filters, postedWithin: null }, today, view === "board").length - visible.length),
    [openJobs, filters, today, view, visible.length],
  );
  const hiddenClosed = useMemo(
    () => (view === "unfit" || view === "ready" ? 0 : filterJobs(openJobs, { ...filters, showClosed: true }, today, view === "board").length - visible.length),
    [openJobs, filters, today, view, visible.length],
  );
  const summary = useMemo(() => summarize(jobs, today), [jobs, today]);
  const selected = jobs.find((job) => job.id === selectedId) ?? null;
  const unfitJob = jobs.find((job) => job.id === unfitId) ?? null;

  const ready = shownStatus === "ready" && Boolean(profile);
  const toApply = DAILY_APPLY_GOAL - summary.appliedToday;
  const crawlActive = runs[0]?.status === "queued" || runs[0]?.status === "running";

  return (
    <>
      <AppHeader
        current="job-tracker"
        demo={demo}
        challenge={JOB_HUNT_CHALLENGE}
        title={
          !ready
            ? "Job tracker"
            : toApply > 0
              ? `${toApply} more application${toApply === 1 ? "" : "s"} today`
              : "Daily goal hit"
        }
        progress={
          ready ? (
            <HeaderProgress
              label={`${summary.appliedToday} of ${DAILY_APPLY_GOAL} applied today`}
              value={summary.appliedToday}
              max={DAILY_APPLY_GOAL}
              steps
            />
          ) : null
        }
        tools={
          ready ? (
            <>
              <button
                className="app-tool is-strong"
                type="button"
                onClick={() => setCrawlOpen(true)}
                disabled={busy || crawlActive}
                title="Crawl every source now and update the listing"
              >
                <Play size={16} aria-hidden /> {crawlActive ? "Crawling…" : "Run crawl now"}
              </button>
              <button className="app-tool" type="button" onClick={() => setSettingsOpen(true)}>
                <Settings size={16} aria-hidden /> Settings
              </button>
              {/* The demo banner already has Exit demo. */}
              {demo ? null : (
                <button className="app-tool is-plain" type="button" onClick={() => void signOut()}>
                  Sign out
                </button>
              )}
            </>
          ) : null
        }
      />
      <main className="jt-page">
        {shownStatus === "boot" ? <p className="jt-meta">Loading the board…</p> : null}

        {shownStatus === "setup" ? (
          <section className="jt-gate">
            <h2>Supabase keys are missing</h2>
            <p>
              Copy <code>.env.example</code> to <code>.env.local</code>, add the project URL and anon key, then restart{" "}
              <code>npm run dev</code>.
            </p>
            <button className="jt-btn jt-btn-ghost" type="button" onClick={startDemo}>
              Explore the demo
            </button>
          </section>
        ) : null}

        {shownStatus === "guest" ? (
          <section className="jt-gate">
            <h2>Your application board</h2>
            <p>Sign in with the Google account on the allowlist.</p>
            <div className="jt-gate-actions">
              <button className="jt-btn" type="button" onClick={() => void signIn()} disabled={busy}>
                Continue with Google
              </button>
              <button className="jt-btn jt-btn-ghost" type="button" onClick={startDemo}>
                Explore the demo
              </button>
            </div>
          </section>
        ) : null}

        {shownStatus === "blocked" ? (
          <section className="jt-gate">
            <h2>This account is not allowed</h2>
            <p>Signed in as {session?.user.email}. Add it to the allowlist, or switch accounts.</p>
            <button className="jt-btn jt-btn-ghost" type="button" onClick={() => void signOut()}>
              Sign out
            </button>
          </section>
        ) : null}

        {shownStatus === "error" ? (
          <section className="jt-gate">
            <h2>The board failed to load</h2>
            <p>{message || "Check that the job tracker migration has been applied."}</p>
            <button className="jt-btn jt-btn-ghost" type="button" onClick={() => void signOut()}>
              Sign out
            </button>
          </section>
        ) : null}

        {shownStatus === "ready" && profile ? (
          <>
            {demo ? (
              <DemoBanner notice={message} onDismissNotice={() => setMessage("")} onExit={exitDemo} />
            ) : null}

            <Toolbar
              summaryBar={
                <SummaryBar
                  summary={summary}
                  focus={filters.focus}
                  onFocus={(focus) => {
                    // The chips count open jobs, so show them where those are.
                    if (view === "unfit" || view === "ready") setView("board");
                    setFilters((f) => ({ ...f, focus: f.focus === focus ? null : focus }));
                  }}
                />
              }
              view={view}
              onView={setView}
              unfitCount={unfitJobs.length}
              readyCount={drafts.length}
              filters={filters}
              onFilters={setFilters}
              sources={[...new Set(jobs.map((job) => job.source))].sort()}
              defaultMinScore={profile.min_score}
              hiddenByScore={hiddenByScore}
              hiddenByAge={hiddenByAge}
              hiddenClosed={hiddenClosed}
              runs={runs}
              now={now}
              onRefresh={() => userId && void load(userId)}
              onExport={() => downloadCsv(visible, today)}
              exportCount={visible.length}
            />

            {message && !demo ? (
              <p className="jt-message" role="status">
                {message}
                <button type="button" className="jt-link" onClick={() => setMessage("")}>
                  Dismiss
                </button>
              </p>
            ) : null}

            {jobs.length === 0 ? (
              <section className="jt-empty">
                <h2>No jobs yet</h2>
                <p>
                  The crawler runs every morning at 3:00 IST. Press <strong>Run crawl now</strong> to fetch jobs immediately, or load
                  the demo rows from <code>supabase/seed/job_tracker_demo.sql</code>.
                </p>
              </section>
            ) : view === "board" ? (
              <JobBoard
                jobs={visible}
                latestRunId={latestFinished?.id ?? null}
                today={today}
                unfitCount={unfitJobs.length}
                onShowUnfit={() => setView("unfit")}
                onMove={moveJob}
                onOpen={setSelectedId}
              />
            ) : view === "ready" ? (
              <ReadyToSend
                drafts={drafts}
                emails={emails}
                jobs={jobs}
                loadError={emailError}
                sending={profile.email_sending}
                search={filters.search}
                pay={profile}
                onSavePay={(pay) => saveProfile({ ...pay }, "Salary saved. Drafts you have not edited now use it.")}
                onSending={(on) =>
                  void saveProfile(
                    { email_sending: on },
                    on ? "Sending is on. Approved emails go out on weekdays, 9:30 AM to 6:00 PM." : "Sending is paused. Nothing goes out until you turn it on.",
                  )
                }
                onSave={saveEmails}
                onTest={sendTestEmail}
                onOpen={setSelectedId}
              />
            ) : view === "unfit" ? (
              <UnfitList
                jobs={visible}
                today={today}
                onOpen={setSelectedId}
                onEdit={setUnfitId}
                onRestore={(id) => moveJob(id, "new")}
              />
            ) : (
              <JobTable jobs={visible} latestRunId={latestFinished?.id ?? null} today={today} onMove={moveJob} onOpen={setSelectedId} />
            )}

            {selected ? (
              <JobDrawer
                key={selected.id}
                job={selected}
                today={today}
                onClose={() => setSelectedId(null)}
                onMove={(next) => moveJob(selected.id, next)}
                onUnfit={() => setUnfitId(selected.id)}
                onUpdate={(patch) => updateJob(selected.id, patch)}
                email={emails.find((row) => row.job_id === selected.id) ?? null}
                salary={salary}
                onAddEmail={(edit) => saveEmails([{ ...edit, jobId: selected.id }], "draft")}
                loadDetails={demo ? demoJobDetails : undefined}
              />
            ) : null}

            {unfitJob ? (
              <UnfitDialog
                key={`unfit-${unfitJob.id}`}
                job={unfitJob}
                error={message}
                onClose={() => setUnfitId(null)}
                onSave={(patch) => updateJob(unfitJob.id, patch)}
              />
            ) : null}

            {crawlOpen ? (
              <CrawlDialog
                defaultDays={profile.lookback_days}
                onClose={() => setCrawlOpen(false)}
                onRun={(days) => void runCrawl(days)}
              />
            ) : null}

            {settingsOpen ? (
              <ProfileSettings profile={profile} onClose={() => setSettingsOpen(false)} onSave={saveProfile} />
            ) : null}
          </>
        ) : null}
      </main>
    </>
  );
}
