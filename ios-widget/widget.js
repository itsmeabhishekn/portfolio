// Habits left: the Claude widget for /htracker/. It reads a few numbers from
// supabase/functions/habit-widget and never signs in: it shows a code, and the
// owner approves that code on the tracker.
const API = "https://edgjmuuiivyqcrtajvtf.supabase.co/functions/v1/habit-widget";
const SITE = "https://abhishekn.dev/htracker/";
const P = (light, dark) => ({ light, dark });
const ACCENT = P("#0A5F3A", "#74DCA6"), EMPTY = P("#0A5F3A33", "#74DCA633");

const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const sayDay = (day, locale, options) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const count = (n, one, many = one + "s") => n + " " + (+n === 1 ? one : many);

const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground, well, ink, gray, accent }) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { font = 15, ...o }) => HStack({ clip: "capsule", ...o }, t(label, font, "semibold", { color }));
  return { t, pill, ink, ground, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    round: (icon, label, action, o = {}) => Button({ action }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, design: "rounded", lineGap: 3, padding: 4, ...FULL } }; };
const { t, pill, ink, ground, second, round, root } = system({ ground: P("#74DCA6", "#0F3D2A"), ink: P("#0B2A1C", "#F2F5F3"), gray: P("#0B2A1CC4", "#F2F5F3B3"), accent: ACCENT });

// The tracker's day ends at noon, so before noon it is still yesterday there.
const habitDay = (now, zone) => dayOf(now - DAY / 2, zone);
const waiting = ctx => !ctx.state.data && ctx.state.code && ctx.now < ctx.state.codeUntil;
// Numbers of an earlier habit day say nothing about today.
const fresh = ctx => ctx.state.data && dayOf(ctx.state.data.day, ctx.timeZone) === habitDay(ctx.now, ctx.timeZone);

async function read(ctx) {
  const offset = -new Date(ctx.now).getTimezoneOffset();
  const r = await fetch(API + "?offset=" + offset, { headers: { "x-widget-secret": storage.get("secret", "") } });
  if (!r.ok) throw new Error("HTTP " + r.status + " for the numbers: " + (await r.text()).slice(0, 200));
  return r.json();
}

// One tile for each habit due today, as large as the room allows.
const GAP = 0.22;
function grid(n, w, h) {
  for (let cols = Math.min(n, 4); ; cols++) {
    const cell = w / (cols + (cols - 1) * GAP), rows = Math.ceil(n / cols), height = cell * (rows + (rows - 1) * GAP);
    if (height <= h || cols >= n) return { cols, height: Math.min(h, height), width: height > h ? h : w };
  }
}
const tiles = (data, w, h, label, o = {}) => { const g = grid(data.length, w, h); return Dots({ data, columns: g.cols, gap: GAP, shape: "rounded", color: ACCENT, empty: EMPTY, width: g.width, height: g.height, label, accentable: true, ...o }); };

const refresh = (label = "Refresh") => round("arrow-clockwise", label, "refresh", { frameAlign: "trailing" });
const open = (o, ...kids) => Link(SITE, VStack({ align: "leading", spacing: 2, maxWidth: "infinity", frameAlign: "topLeading", ...o }, kids));
const gap = () => Spacer({ minLength: 8 });

function connectView(ctx) {
  const f = ctx.family, s = ctx.state, small = f === "small", wait = waiting(ctx), tall = f === "large" || f === "extraLarge" || f === "extraWide";
  const code = wait ? s.code.slice(0, 3) + "-" + s.code.slice(3) : "";
  const title = small ? "Habits left" : "Habits left today";
  const value = wait ? code : small ? "Not linked" : "Not connected";
  const size = small ? (wait ? 20 : 17) : wait ? 34 : 28;
  const line = wait ? (small ? "Same code there?" : "Approve if the tracker shows this code") : s.failed ? (small ? "No code, try " + s.failed : "No code yet after " + count(s.failed, "try", "tries")) : small ? "Needs your OK" : "Approve it once on your tracker";
  const words = VStack({ align: "leading", spacing: 2, maxWidth: "infinity", frameAlign: "leading" }, second(title), t(value, size, "bold", { accentable: true }), second(line, 13));
  const side = tall ? 40 : 36, wide = { height: side, maxWidth: "infinity", background: ink };
  const act = HStack({ spacing: 8, margin: { horizontal: -4, bottom: -4 }, maxWidth: "infinity" },
    wait ? Link(SITE + "?connect=" + s.code, { maxWidth: "infinity" }, pill("Approve", ground, wide)) : Button({ action: "connect", maxWidth: "infinity" }, pill("Connect", ground, wide)),
    wait ? Button({ action: "refresh" }, small ? Icon("arrow-clockwise", { label: "Check approval", font: 17, color: ink, width: 36, height: 36, border: { color: { color: ink, opacity: 0.3 }, width: 1 }, clip: "circle" })
      : pill("Check", ink, { height: side, padding: { horizontal: 16 }, border: { color: { color: ink, opacity: 0.3 }, width: 1 } })) : null);
  if (!tall) return VStack({ ...root, align: "leading", spacing: 0 }, words, gap(), act);
  // The three steps, on the same tiles that later stand for habits.
  const steps = ["Get a code here", "Approve it on the tracker", "See your day here"], at = wait ? 1 : 0, big = f !== "large";
  const plan = VStack({ align: "leading", spacing: big ? 24 : 12, maxWidth: "infinity", frameAlign: "leading" }, steps.map((step, i) => HStack({ spacing: 12, maxWidth: "infinity", frameAlign: "leading" },
    ZStack({ width: big ? 64 : 44, height: big ? 64 : 44 }, RoundedRectangle({ radius: 12, fill: i <= at ? ACCENT : EMPTY }), t(i + 1, 17, "bold", { color: i <= at ? ground : ink })),
    t(step, big ? 17 : 15, i === at ? "semibold" : "regular"))));
  if (f === "extraWide") return HStack({ ...root, spacing: 32 }, VStack({ ...FULL, align: "leading", spacing: 0 }, words, gap(), act), VStack({ ...FULL, frameAlign: "leading" }, plan));
  return VStack({ ...root, align: "leading", spacing: 0 }, words, gap(), plan, gap(), act);
}

function dayView(ctx) {
  const f = ctx.family, W = ctx.width - 40, d = ctx.state.data, now = fresh(ctx);
  const total = now ? d.total : 0, done = now ? d.done : 0, left = now ? d.left : 0, risk = now ? d.atRisk : 0;
  const allDone = now && total > 0 && left === 0;
  const label = !now ? "Habits" : allDone ? "Habits today" : f === "small" ? "Habits left" : "Habits left today";
  const value = !now ? "New day" : total === 0 ? "None due" : allDone ? (done === total ? "All done" : "Closed") : String(left);
  const word = value.length > 3, sum = now ? done + " of " + total + " done" : "Nothing ticked yet";
  const alert = risk > 0 ? risk + " at risk" : allDone ? "See you tomorrow" : "None at risk";
  const marks = Array.from({ length: Math.min(40, Math.max(1, total || 7)) }, (_, i) => (i < done ? 1 : 0));
  const say = sum + ", " + alert, perfect = count(d.perfectDays, "perfect day"), level = "Level " + d.level;
  const hero = size => [second(label), t(value, word ? 28 : size, "bold", { contentTransition: "numericText", accentable: true })];

  const header = (size, button = true) => HStack({ spacing: 8, align: "top", maxWidth: "infinity" }, open({}, hero(size)), button ? refresh("Refresh") : null);

  if (f === "small") return VStack({ ...root, align: "leading", spacing: 0 },
    HStack({ spacing: 0, align: "top", maxWidth: "infinity" }, open({}, second(label), t(value, word ? 20 : 34, "bold", { contentTransition: "numericText", accentable: true })), refresh()),
    Spacer({ minLength: 5 }), tiles(marks, W, 33, say), Spacer({ minLength: 5 }), t(risk > 0 ? alert + " today" : sum, 13, "semibold"));

  if (f === "medium") return VStack({ ...root, align: "leading", spacing: 0 },
    HStack({ spacing: 16, align: "top", maxWidth: "infinity" }, open({}, hero(34), second(sum, 15)),
      VStack({ align: "leading", spacing: 4, width: 150 }, HStack({ spacing: 0, width: 150 }, t(alert, 15, "semibold", { maxWidth: "infinity", frameAlign: "leading" }), refresh()), tiles(marks, 150, 50, say))),
    gap(), HStack({ spacing: 8, maxWidth: "infinity" }, second(level + ", " + d.xp + " of " + d.xpGoal + " XP", 13, { maxWidth: "infinity", frameAlign: "leading" }), second(perfect, 13)));

  const today = habitDay(ctx.now, ctx.timeZone), last = dayOf(d.day, ctx.timeZone);
  // Share of each day's habits that was done, oldest first, today at the end.
  const days = n => Array.from({ length: n }, (_, i) => { const day = today - (n - 1 - i), at = d.history.length - 1 - (last - day); return { day, v: day > last ? 0 : d.history[at] ?? 0 }; });
  const week = (w, h) => HStack({ spacing: 0, width: w }, days(7).map(({ day, v }, i) => VStack({ spacing: 4, width: w / 7 },
    ZStack({ align: "bottom", frameAlign: "bottom", width: 20, height: h }, Capsule({ fill: v > 0 ? ACCENT : EMPTY, width: 20, height: Math.max(20, v * h), label: sayDay(day, ctx.locale, { weekday: "long" }) + ", " + Math.round(v * 100) + "%" })),
    (i === 6 ? t : second)(sayDay(day, ctx.locale, { weekday: "narrow" }), 13, i === 6 ? "semibold" : undefined))));
  const xp = w => VStack({ align: "leading", spacing: 8, width: w }, HStack({ spacing: 8, width: w }, t(level, 15, "semibold", { maxWidth: "infinity", frameAlign: "leading" }), second(d.xp + " of " + d.xpGoal + " XP")),
    ZStack({ align: "leading", width: w, height: 8, clip: "capsule" }, Rectangle({ fill: EMPTY }), Rectangle({ fill: ACCENT, width: (w * d.xp) / d.xpGoal, height: 8 })));
  const top = button => VStack({ align: "leading", spacing: 2, maxWidth: "infinity" }, header(48, button), HStack({ spacing: 8, maxWidth: "infinity" }, second(sum, 15, { maxWidth: "infinity", frameAlign: "leading" }), t(alert, 15, "semibold")));
  const past = (w, h, end) => VStack({ align: "leading", spacing: 12, width: w }, HStack({ spacing: 8, width: w }, t("Last 4 weeks", 15, "semibold", { maxWidth: "infinity", frameAlign: "leading" }), end),
    Dots({ data: days(28).map(p => p.v), columns: 7, gap: GAP, shape: "rounded", color: ACCENT, empty: EMPTY, today: 27, width: w, height: h, label: "Share of habits done on each of the last 28 days" }));

  if (f === "extraWide") { const w = (W - 32) / 2; return HStack({ ...root, spacing: 32 },
    VStack({ width: w, maxHeight: "infinity", align: "leading", spacing: 0 }, top(false), gap(), tiles(marks, w, 130, say), gap(), xp(w), second(perfect, 13, { padding: { top: 8 } })),
    VStack({ width: w, maxHeight: "infinity", align: "leading", spacing: 0 }, past(w, 188, refresh()), gap(), week(w, 50))); }
  if (f === "extraLarge") return VStack({ ...root, align: "leading", spacing: 0 }, top(true), gap(), tiles(marks, W, 96, say), gap(), xp(W), gap(), past(W, 168, second(perfect)));
  return VStack({ ...root, align: "leading", spacing: 0 }, top(true), gap(), tiles(marks, W, 88, say), gap(), week(W, 44), gap(), HStack({ spacing: 8, maxWidth: "infinity" }, second(level + ", " + d.xp + " of " + d.xpGoal + " XP", 13, { maxWidth: "infinity", frameAlign: "leading" }), second(perfect, 13)));
}

const shortState = ctx => (fresh(ctx) ? ctx.state.data.done + " of " + ctx.state.data.total : ctx.state.data ? "New day" : "Not connected");
widget = {
  layout: 2,
  initialState: { code: "", codeUntil: 0, failed: 0, data: null },
  refreshMinutes: 30,
  async load(ctx) {
    const got = await read(ctx), s = ctx.state;
    if (got.state === "ok") { s.data = got; s.code = ""; s.failed = 0; }
    // Removed on the tracker, or the code ran out: keep nothing.
    else if (got.state === "unknown") { s.data = null; s.code = ""; }
  },
  actions: {
    async connect(ctx) {
      const s = ctx.state, r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start", name: "iPhone widget" }) });
      const got = r.ok ? await r.json() : {};
      s.failed = got.code ? 0 : s.failed + 1;
      if (s.failed) return;
      storage.set("secret", got.secret);
      s.code = got.code;
      s.codeUntil = ctx.now + got.minutes * 60000;
    },
    async refresh(ctx) { await widget.load(ctx); },
  },
  // The habit day turns at noon, and a code runs out.
  timeline(ctx) {
    const noon = new Date(ctx.now); noon.setHours(12, 0, 1, 0);
    if (noon.getTime() <= ctx.now) noon.setDate(noon.getDate() + 1);
    const times = [noon.getTime()];
    if (waiting(ctx)) times.push(ctx.state.codeUntil + 1000);
    return times.sort((a, b) => a - b).map(at => ({ at, state: {} }));
  },
  render: ctx => (ctx.state.data ? dayView(ctx) : connectView(ctx)),
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => (fresh(ctx) && ctx.state.data.total > 0 ? Gauge({ value: ctx.state.data.done, max: ctx.state.data.total, valueLabel: String(ctx.state.data.done), label: "Habits done", style: "circularCapacity" }) : VStack({ spacing: 0 }, Icon("list-checks", { font: 20, label: "Habits" }), Text("–", { font: 15 }))),
    rectangular: ctx => VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      Text("Habits", { font: 15, weight: "semibold", lineLimit: 1 }),
      Text(fresh(ctx) ? shortState(ctx) + " done" : shortState(ctx), { font: 15, lineLimit: 1 }),
      fresh(ctx) ? Text(ctx.state.data.atRisk > 0 ? ctx.state.data.atRisk + " at risk today" : ctx.state.data.left + " left today", { font: 15, color: "secondary", lineLimit: 1 }) : null),
    inline: ctx => Text(fresh(ctx) ? shortState(ctx) + " habits" : "Habits: " + shortState(ctx).toLowerCase()),
  },
};
