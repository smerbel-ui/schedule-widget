// Training Ticks home-screen widget for the Scriptable app (iOS).
// Shows today's fixed sessions, the phase/week and the next race. Tap it to open the tick-off app.
// Ticks live in the web app, so this widget lists today's sessions without tick state.
//
// Setup: set APP_URL to where the web app is hosted (e.g. GitHub Pages), paste this into
// a new Scriptable script, then add a Scriptable widget (small or medium) and pick this script.

const APP_URL = "https://smerbel-ui.github.io/schedule-widget/";
const TZ_OFFSET_H = 10; // Australia/Brisbane, no daylight saving

const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function brisbaneToday() {
  const d = new Date(Date.now() + TZ_OFFSET_H * 3600e3);
  return d.toISOString().slice(0, 10);
}
const toDate = (s) => new Date(s + "T00:00:00Z");
const dayIdx = (s) => (toDate(s).getUTCDay() + 6) % 7;
const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);

async function loadConfig() {
  const fm = FileManager.local();
  const cachePath = fm.joinPath(fm.cacheDirectory(), "training-ticks.json");
  try {
    const cfg = await new Request(APP_URL + "tasks.json").loadJSON();
    fm.writeString(cachePath, JSON.stringify(cfg));
    return cfg;
  } catch (e) {
    if (fm.fileExists(cachePath)) return JSON.parse(fm.readString(cachePath));
    throw e;
  }
}

async function build() {
  const w = new ListWidget();
  w.url = APP_URL;
  w.backgroundColor = Color.dynamic(new Color("#f5f5f2"), new Color("#0f1115"));
  const text = Color.dynamic(new Color("#16181d"), new Color("#eceef1"));
  const muted = Color.dynamic(new Color("#6b7078"), new Color("#8b919b"));
  const accent = Color.dynamic(new Color("#1f8a5b"), new Color("#3fc286"));
  w.setPadding(12, 14, 12, 14);

  let cfg;
  try { cfg = await loadConfig(); } catch (e) {
    const t = w.addText("Couldn't load tasks.json"); t.textColor = muted; t.font = Font.systemFont(12);
    return w;
  }

  const today = brisbaneToday();
  const phase = cfg.phases.find((p) => today >= p.start && today <= p.end) || cfg.phases[cfg.phases.length - 1];
  const list = phase.tasks || cfg.templates[phase.template] || [];
  const live = (t) => (!t.from || today >= t.from) && (!t.until || today <= t.until);
  // fixed sessions for today, training first (habits and weekly items live in the app)
  const tasks = list.filter((t) => t.days && live(t) && t.days.includes(DAY_KEYS[dayIdx(today)]) && t.group !== "habits")
    .sort((a, b) => (a.group === "training" ? 0 : 1) - (b.group === "training" ? 0 : 1));
  const extra = list.filter((t) => live(t) && (t.weekly || t.due || t.group === "habits")).length;
  const monday = new Date(toDate(today).getTime() - dayIdx(today) * 86400000).toISOString().slice(0, 10);
  const phaseMonday = new Date(toDate(phase.start).getTime() - dayIdx(phase.start) * 86400000).toISOString().slice(0, 10);
  const wk = Math.floor(daysBetween(phaseMonday, monday) / 7) + 1;

  const head = w.addText(`${phase.name} · Week ${wk}`.toUpperCase());
  head.font = Font.semiboldSystemFont(10); head.textColor = muted;
  w.addSpacer(4);

  const large = config.widgetFamily !== "small";
  const maxRows = large ? 5 : 4;
  for (const t of tasks.slice(0, maxRows)) {
    const row = w.addStack(); row.centerAlignContent();
    const dot = row.addText("○ "); dot.textColor = t.group === "study" ? muted : accent; dot.font = Font.systemFont(13);
    const title = row.addText(t.title); title.textColor = text; title.lineLimit = 1;
    title.font = t.group === "study" ? Font.systemFont(13) : Font.semiboldSystemFont(13);
    title.minimumScaleFactor = 0.8;
    w.addSpacer(2);
  }
  const more = tasks.length - maxRows + extra;
  if (more > 0) { const m = w.addText(`+ ${more} more in the app`); m.textColor = muted; m.font = Font.systemFont(11); }

  w.addSpacer();
  const next = (cfg.races || []).filter((r) => r.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  if (next) {
    const d = daysBetween(today, next.date);
    const r = w.addText(`${large ? next.name : next.name.split(" ")[0]} · ${Math.floor(d / 7)}w ${d % 7}d`);
    r.font = Font.systemFont(10); r.textColor = muted; r.lineLimit = 1;
  }

  // refresh just after Brisbane midnight
  const now = Date.now();
  const nextMidnightUtc = toDate(today).getTime() + 86400000 - TZ_OFFSET_H * 3600e3 + 60e3;
  w.refreshAfterDate = new Date(Math.max(nextMidnightUtc, now + 15 * 60e3));
  return w;
}

const widget = await build();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
