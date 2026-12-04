(() => {
  "use strict";

  const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const STORE_KEY = "ticks.v1";
  const LOG_KEY = "log.v1";
  const FEELS = ["Easy", "Good", "Hard", "Rough"];
  const PENCIL = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 2.5l3 3L6 13H3v-3z"/></svg>';
  const CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>';

  let cfg = null;
  let selected = null; // YYYY-MM-DD shown in the list
  let logWeek = null;  // Monday of the week shown in the training log
  let editing = null;  // { date, id } open in the note sheet

  // ---------- dates (YYYY-MM-DD strings in the plan timezone) ----------
  const todayStr = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: cfg.timezone || "Australia/Brisbane" }).format(new Date());
  const toDate = (s) => new Date(s + "T00:00:00Z");
  const toStr = (d) => d.toISOString().slice(0, 10);
  const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return toStr(d); };
  const dayIdx = (s) => (toDate(s).getUTCDay() + 6) % 7; // Mon = 0
  const mondayOf = (s) => addDays(s, -dayIdx(s));
  const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
  const shortDate = (s) => DAY_NAMES[dayIdx(s)] + " " + toDate(s).getUTCDate() + " " +
    toDate(s).toLocaleString("en-AU", { month: "short", timeZone: "UTC" });

  // ---------- storage ----------
  // ticks = { "YYYY-MM-DD": {id: "done" | sessions that day (weekly items)}, "w:<monday>": {id: count}, "once": {id: "YYYY-MM-DD done"} }
  // logs  = { "YYYY-MM-DD": {id: {dist, dur, feel, note}} }  — optional training notes, kept separately
  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
  }
  function save() {
    const cutoff = addDays(todayStr(), -400);
    for (const k of Object.keys(ticks)) {
      const date = k.startsWith("w:") ? k.slice(2) : k;
      if ((/^\d{4}-/.test(date) && date < cutoff) || !Object.keys(ticks[k]).length) delete ticks[k];
    }
    try { localStorage.setItem(STORE_KEY, JSON.stringify(ticks)); } catch { /* private mode */ }
  }
  function loadLogs() {
    try { return JSON.parse(localStorage.getItem(LOG_KEY)) || {}; } catch { return {}; }
  }
  function saveLogs() {
    const cutoff = addDays(todayStr(), -400);
    for (const k of Object.keys(logs)) if (k < cutoff || !Object.keys(logs[k]).length) delete logs[k];
    try { localStorage.setItem(LOG_KEY, JSON.stringify(logs)); } catch { /* private mode */ }
  }
  let logs = {};
  let ticks = {};
  const bucket = (k) => ticks[k] || (ticks[k] = {});

  // ---------- plan ----------
  function phaseFor(date) {
    const ps = cfg.phases || [];
    return ps.find((p) => date >= p.start && date <= p.end)
      || (ps.length && date < ps[0].start ? ps[0] : ps[ps.length - 1]);
  }
  const kindOf = (t) => (t.due ? "once" : t.weekly ? "weekly" : "day");
  // Training items get a note button. Default: group "training"; "log": true/false overrides.
  const isTraining = (t) => (t.log !== undefined ? !!t.log : t.group === "training") && kindOf(t) !== "once";

  // Everything visible on a date: day tasks for that weekday, weekly items, open milestones.
  function itemsFor(date) {
    const p = phaseFor(date);
    const list = (p && (p.tasks || cfg.templates[p.template])) || [];
    const key = DAY_KEYS[dayIdx(date)];
    return list.filter((t) => {
      if (t.from && date < t.from) return false;
      if (t.until && date > t.until) return false;
      const k = kindOf(t);
      if (k === "day") return t.days.includes(key);
      if (k === "once") { const done = (ticks.once || {})[t.id]; return !done || done >= date; }
      return true;
    });
  }

  const weekCount = (date, t) => (ticks["w:" + mondayOf(date)] || {})[t.id] || 0;
  // Sessions of a weekly item ticked on one day (older ticks only have the weekly count).
  const daySessions = (date, t) => +((ticks[date] || {})[t.id]) || 0;
  function isDone(date, t) {
    const k = kindOf(t);
    if (k === "weekly") return weekCount(date, t) >= t.weekly;
    if (k === "once") { const d = (ticks.once || {})[t.id]; return !!d && d <= date; }
    return !!(ticks[date] || {})[t.id];
  }

  function toggle(date, t, box) {
    const k = kindOf(t);
    if (k === "weekly") {
      const b = bucket("w:" + mondayOf(date));
      const c = b[t.id] || 0;
      // tap an empty box to add one; tap a filled box to take one off
      const next = box < c ? c - 1 : Math.min(c + 1, t.weekly);
      if (next > c) { const db = bucket(date); db[t.id] = daySessions(date, t) + 1; }
      else if (next < c) takeSession(date, t);
      if (next) b[t.id] = next; else delete b[t.id];
    } else if (k === "once") {
      const b = bucket("once");
      if (b[t.id]) delete b[t.id]; else b[t.id] = date;
    } else {
      const b = bucket(date);
      if (b[t.id]) delete b[t.id]; else b[t.id] = "done";
    }
    save();
    render();
    if (navigator.vibrate) navigator.vibrate(8);
  }

  // Remove one session of a weekly item: from this day if it has one, else the latest day that week.
  function takeSession(date, t) {
    const mon = mondayOf(date);
    const order = [date];
    for (let i = 6; i >= 0; i--) { const d = addDays(mon, i); if (d !== date) order.push(d); }
    for (const d of order) {
      const n = daySessions(d, t);
      if (n > 0) { if (n > 1) ticks[d][t.id] = n - 1; else delete ticks[d][t.id]; return; }
    }
  }

  // ---------- training notes ----------
  const logFor = (date, id) => (logs[date] || {})[id];
  const logText = (l) => (l ? [l.dist, l.dur, l.feel, l.note].filter(Boolean).map(esc).join(" · ") : "");

  function openLog(date, t) {
    editing = { date, id: t.id };
    const l = logFor(date, t.id) || {};
    const f = $("logForm");
    f.dist.value = l.dist || ""; f.dur.value = l.dur || ""; f.note.value = l.note || "";
    setFeel(l.feel || "");
    $("logTitle").textContent = t.title;
    $("logDate").textContent = date === todayStr() ? "Today" : shortDate(date);
    $("logClear").hidden = !logFor(date, t.id);
    const dlg = $("logDlg");
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  function closeLog() {
    const dlg = $("logDlg");
    if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
    editing = null;
  }
  function setFeel(v) {
    $("logForm").dataset.feel = v;
    for (const b of document.querySelectorAll(".chip")) b.setAttribute("aria-pressed", String(b.dataset.feel === v));
  }
  function findTaskOn(date, id) { return itemsFor(date).find((t) => t.id === id); }

  // Save (entry) or clear (null) the note. Saving a note for a session that isn't ticked yet ticks it.
  function writeLog(entry) {
    if (!editing) return;
    const { date, id } = editing;
    const t = findTaskOn(date, id);
    if (entry && Object.values(entry).some(Boolean)) {
      (logs[date] || (logs[date] = {}))[id] = entry;
      if (t) {
        const k = kindOf(t);
        if (k === "day" && !isDone(date, t)) bucket(date)[id] = "done";
        if (k === "weekly" && !daySessions(date, t) && weekCount(date, t) < t.weekly) {
          bucket(date)[id] = 1;
          const wb = bucket("w:" + mondayOf(date)); wb[id] = (wb[id] || 0) + 1;
        }
      }
    } else if (logs[date]) delete logs[date][id];
    saveLogs(); save(); closeLog(); render();
  }

  // ---------- Garmin sync ----------
  // sync = { url, pass, from: first date synced, last: ms of last good sync, msg, err,
  //          applied: { activityId: { d: date, id: task id or "" } } }
  // Each Garmin activity is applied once, so unticking a session by hand sticks.
  const SYNC_KEY = "sync.v1";
  const SYNC_EVERY = 15 * 60 * 1000;
  let sync = {};
  let syncing = false;
  function loadSync() {
    try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch { return {}; }
  }
  function saveSync() {
    const cutoff = addDays(todayStr(), -60);
    for (const [k, v] of Object.entries(sync.applied || {})) if (v.d < cutoff) delete sync.applied[k];
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(sync)); } catch { /* private mode */ }
  }
  const connected = () => !!(sync.url && sync.pass);

  // Garmin activity type → swim / ride / run / strength (null = not a planned session type).
  function sportOf(type) {
    const t = String(type || "").toLowerCase();
    if (/swim/.test(t)) return "swim";
    if (/cycl|bik|ride|spin/.test(t)) return "ride";
    if (/run/.test(t)) return "run";
    if (/strength|weight/.test(t)) return "strength";
    return null;
  }
  const DEFAULT_MATCH = { swim: ["swim"], ride: ["long-ride", "spin"], run: ["long-run", "run"], strength: ["lift"] };

  // Tick the first open matching session on that day. Returns the task ticked, or null.
  function applyActivity(a) {
    const sport = sportOf(a.type);
    const ids = sport ? ((cfg.sync && cfg.sync.match) || DEFAULT_MATCH)[sport] || [] : [];
    const items = itemsFor(a.date);
    for (const id of ids) {
      const t = items.find((x) => x.id === id);
      if (!t) continue;
      const k = kindOf(t);
      if (k === "day" && !isDone(a.date, t)) bucket(a.date)[id] = "done";
      else if (k === "weekly" && weekCount(a.date, t) < t.weekly) {
        bucket(a.date)[id] = daySessions(a.date, t) + 1;
        const wb = bucket("w:" + mondayOf(a.date)); wb[id] = (wb[id] || 0) + 1;
      } else continue;
      if (!logFor(a.date, id)) (logs[a.date] || (logs[a.date] = {}))[id] = activityLog(a, sport);
      return t;
    }
    return null;
  }
  function activityLog(a, sport) {
    const m = a.meters || 0, s = a.seconds || 0;
    const dist = sport === "strength" || m < 50 ? "" : sport === "swim" ? Math.round(m) + " m" : (m / 1000).toFixed(1).replace(/\.0$/, "") + " km";
    const h = Math.floor(s / 3600), mins = Math.round((s % 3600) / 60);
    const dur = !s ? "" : h ? `${h} h ${String(mins).padStart(2, "0")} min` : `${Math.max(1, mins)} min`;
    return { dist, dur, feel: "", note: a.hr ? `Avg HR ${a.hr}` : "", src: "garmin" };
  }

  async function runSync(manual) {
    if (!connected() || syncing) return;
    if (!manual && sync.last && Date.now() - sync.last < SYNC_EVERY) return;
    syncing = true; renderSync();
    const today = todayStr();
    if (!sync.from) sync.from = addDays(mondayOf(today), -7); // first connect: this week and last week only
    sync.applied = sync.applied || {};
    const recent = addDays(today, -4);
    const since = sync.last && recent > sync.from ? recent : sync.from;
    try {
      const res = await fetch(sync.url.replace(/\/+$/, "") + "/activities?since=" + since, { headers: { Authorization: "Bearer " + sync.pass }, cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Helper error " + res.status);
      ticks = load(); logs = loadLogs(); // pick up anything ticked since this tab loaded
      const done = [];
      const list = (body.activities || []).filter((a) => a.id && a.date >= sync.from && a.date <= today && !sync.applied[a.id]);
      list.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
      for (const a of list) {
        const t = applyActivity(a);
        sync.applied[a.id] = { d: a.date, id: t ? t.id : "" };
        if (t) done.push(t.title.split(",")[0]);
      }
      sync.last = Date.now(); sync.err = "";
      if (done.length) { sync.msg = "Ticked " + done.join(", "); sync.msgAt = Date.now(); }
      save(); saveLogs();
    } catch (err) {
      sync.err = err.message === "Failed to fetch" ? "Couldn't reach the helper" : err.message;
    }
    syncing = false;
    saveSync();
    render();
  }

  function agoText(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago";
  }
  function renderSync() {
    const el = $("sync");
    if (!el) return;
    if (!connected()) { el.innerHTML = `<span class="sm">Auto-tick from Garmin</span><button class="sbtn" id="syncSetup">Connect</button>`; return; }
    const status = syncing ? "Syncing…" : sync.err ? `<span class="serr">${esc(sync.err)}</span>`
      : [sync.last ? "Synced " + agoText(sync.last) : "Not synced yet", sync.msg && Date.now() - (sync.msgAt || 0) < 12 * 3600000 && esc(sync.msg)].filter(Boolean).join(" · ");
    el.innerHTML = `<button class="sname" id="syncSetup" aria-label="Garmin settings">Garmin</button><span class="sm">${status}</span>
      <button class="sbtn" id="syncNow" ${syncing ? "disabled" : ""}>Sync</button>`;
  }
  function openSync() {
    const f = $("syncForm");
    f.url.value = sync.url || ""; f.pass.value = sync.pass || "";
    $("syncOff").hidden = !connected();
    const dlg = $("syncDlg");
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  function closeSync() {
    const dlg = $("syncDlg");
    if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
  }

  // ---------- stats ----------
  function dayTotals(date) {
    const items = itemsFor(date);
    return { done: items.filter((t) => isDone(date, t)).length, total: items.length };
  }
  // Streak = consecutive days where every "streak" task scheduled that day is ticked.
  // An unfinished today never breaks it.
  const kept = (d) => itemsFor(d).filter((t) => t.streak).every((t) => isDone(d, t));
  function streak() {
    const today = todayStr();
    let n = kept(today) ? 1 : 0;
    for (let d = addDays(today, -1), i = 0; i < 1000 && kept(d) && d >= (phaseFor(d) || {}).start; d = addDays(d, -1), i++) n++;
    return n;
  }

  // ---------- render ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function render() {
    const today = todayStr();
    if (!selected || mondayOf(selected) !== mondayOf(today)) selected = today;
    const monday = mondayOf(today);
    const p = phaseFor(today);
    const wk = p ? Math.floor(daysBetween(mondayOf(p.start), monday) / 7) + 1 : null;
    $("phase").textContent = p ? `${p.name} · Week ${wk}` : "";
    $("title").textContent = selected === today ? "Today" : shortDate(selected);

    const tot = dayTotals(selected);
    $("sDay").textContent = tot.done + "/" + tot.total;
    $("sDayLabel").textContent = selected === today ? "Done today" : "Done " + DAY_NAMES[dayIdx(selected)];
    $("sStreak").textContent = String(streak());

    // week strip
    let wh = "";
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      const t = dayTotals(d);
      const pct = t.total ? Math.round((t.done / t.total) * 100) : 0;
      const cls = ["day", d === today && "today", d === selected && "sel", t.total && t.done === t.total && "full"].filter(Boolean).join(" ");
      wh += `<button class="${cls}" data-date="${d}" aria-label="${DAY_NAMES[i]} ${t.done} of ${t.total} done">
        <div class="dn">${DAY_NAMES[i]}</div><div class="dd">${toDate(d).getUTCDate()}</div>
        <div class="bar"><i style="width:${pct}%"></i></div></button>`;
    }
    $("week").innerHTML = wh;

    // list
    let lh = "", lastGroup = null;
    for (const t of itemsFor(selected)) {
      const g = t.group || "tasks";
      if (g !== lastGroup) { lh += `<div class="group">${esc(g)}</div>`; lastGroup = g; }
      const k = kindOf(t);
      const done = isDone(selected, t);
      let note = t.note || "";
      if (k === "once") {
        const left = daysBetween(selected, t.due);
        const due = left < 0 ? `<span class="overdue">Overdue (${shortDate(t.due)})</span>` : left === 0 ? `<span class="overdue">Due today</span>` : `Due ${shortDate(t.due)}`;
        note = done ? note : [due, esc(note)].filter(Boolean).join(" · ");
      } else note = esc(note);
      const lg = isTraining(t) ? logFor(selected, t.id) : null;
      const logLine = lg ? `<div class="logline">${logText(lg)}</div>` : "";
      const logBtn = isTraining(t)
        ? `<button class="logbtn ${lg ? "has" : ""}" data-log="${esc(t.id)}" aria-label="${lg ? "Edit" : "Add"} note for ${esc(t.title)}">${PENCIL}</button>` : "";

      if (k === "weekly" && t.weekly > 1) {
        const c = weekCount(selected, t);
        let boxes = "";
        for (let i = 0; i < t.weekly; i++)
          boxes += `<button class="box mini ${i < c ? "on" : ""}" data-id="${esc(t.id)}" data-box="${i}" aria-label="${esc(t.title)} ${i + 1}">${CHECK}</button>`;
        lh += `<div class="task multi ${done ? "done" : ""}">
          <span class="txt"><div class="ttl">${esc(t.title)} <span class="cnt">${c}/${t.weekly} this week</span></div>${note ? `<div class="note">${note}</div>` : ""}${logLine}</span>
          ${logBtn}<span class="boxes">${boxes}</span></div>`;
      } else {
        lh += `<div class="task ${done ? "done" : ""}" role="button" tabindex="0" data-id="${esc(t.id)}" data-box="0" aria-pressed="${done}">
          <span class="box">${CHECK}</span>
          <span class="txt"><div class="ttl">${esc(t.title)}</div>${note ? `<div class="note">${note}</div>` : ""}${logLine}</span>${logBtn}</div>`;
      }
    }
    $("list").innerHTML = lh || '<div class="empty">Nothing scheduled.</div>';

    const next = (cfg.races || []).filter((r) => r.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    if (next) {
      const d = daysBetween(today, next.date);
      $("race").innerHTML = `<b>${esc(next.name)}</b> in ${d === 0 ? "— today" : Math.floor(d / 7) + "w " + (d % 7) + "d"}${next.goal ? " · goal " + esc(next.goal) : ""}${next.note ? " · " + esc(next.note) : ""}`;
    } else $("race").textContent = "";
    $("rules").innerHTML = (cfg.rules || []).map((r) => `<li>${esc(r)}</li>`).join("");
    renderLog(today);
  }

  // Weekly training log: completed sessions per day with their notes, sessions done/planned, streak.
  function renderLog(today) {
    const thisMon = mondayOf(today);
    if (!logWeek || logWeek > thisMon) logWeek = thisMon;
    const sess = (d, t, n) => {
      const l = logFor(d, t.id);
      return `<button class="lsess" data-ldate="${d}" data-lid="${esc(t.id)}"><span class="lt">${esc(t.title)}${n > 1 ? ` ×${n}` : ""}</span>${l ? `<span class="ln">${logText(l)}</span>` : ""}</button>`;
    };
    let planned = 0, done = 0, rows = "";
    const weeklyItems = itemsFor(logWeek).filter((t) => isTraining(t) && kindOf(t) === "weekly");
    const placed = {};
    for (const t of weeklyItems) { planned += t.weekly; done += Math.min(weekCount(logWeek, t), t.weekly); placed[t.id] = 0; }
    for (let i = 0; i < 7; i++) {
      const d = addDays(logWeek, i);
      let items = "";
      const dayTasks = itemsFor(d).filter((t) => isTraining(t) && kindOf(t) === "day");
      if (d > today) {
        const plan = dayTasks.map((t) => `<span class="plan">${esc(t.title)}</span>`).join("");
        rows += `<div class="lday future"><div class="ldn">${DAY_NAMES[i]} ${toDate(d).getUTCDate()}</div><div class="lsl">${plan || '<span class="none">—</span>'}</div></div>`;
      }
      if (d <= today) {
        for (const t of dayTasks) if (isDone(d, t)) { done++; items += sess(d, t, 1); }
        for (const t of weeklyItems) { const n = daySessions(d, t); if (n) { placed[t.id] += n; items += sess(d, t, n); } }
      }
      planned += dayTasks.length;
      if (d > today) continue;
      const streakDay = itemsFor(d).some((t) => t.streak) && kept(d);
      rows += `<div class="lday ${d === today ? "today" : ""}"><div class="ldn">${DAY_NAMES[i]} ${toDate(d).getUTCDate()}${streakDay ? '<span class="kept" title="Streak kept">●</span>' : ""}</div>
        <div class="lsl">${items || '<span class="none">—</span>'}</div></div>`;
    }
    // ticks from before per-day tracking: counted for the week, day unknown
    let loose = "";
    for (const t of weeklyItems) {
      const n = Math.min(weekCount(logWeek, t), t.weekly) - placed[t.id];
      if (n > 0) loose += `<span class="lsess static"><span class="lt">${esc(t.title)}${n > 1 ? ` ×${n}` : ""}</span></span>`;
    }
    if (loose) rows += `<div class="lday"><div class="ldn">Any day</div><div class="lsl">${loose}</div></div>`;

    $("logRange").textContent = logWeek === thisMon ? "This week" : "Week of " + shortDate(logWeek).slice(4);
    $("logNext").disabled = logWeek >= thisMon;
    $("logStats").innerHTML = `<b>${done}/${planned}</b> sessions · <b>${streak()}</b> day streak`;
    $("logDays").innerHTML = rows;
    renderSync();
  }

  // ---------- events ----------
  const findTask = (id) => itemsFor(selected).find((t) => t.id === id);
  document.addEventListener("click", (e) => {
    const lb = e.target.closest("[data-log]");
    if (lb) { const t = findTask(lb.dataset.log); if (t) openLog(selected, t); return; }
    const ls = e.target.closest("[data-lid]");
    if (ls) { const t = findTaskOn(ls.dataset.ldate, ls.dataset.lid); if (t) openLog(ls.dataset.ldate, t); return; }
    const chip = e.target.closest(".chip");
    if (chip) { setFeel($("logForm").dataset.feel === chip.dataset.feel ? "" : chip.dataset.feel); return; }
    if (e.target.closest("#logClear")) { writeLog(null); return; }
    if (e.target.closest("#logCancel")) { closeLog(); return; }
    if (e.target.closest("#syncSetup")) { openSync(); return; }
    if (e.target.closest("#syncNow")) { runSync(true); return; }
    if (e.target.closest("#syncCancel")) { closeSync(); return; }
    if (e.target.closest("#syncOff")) { sync = {}; saveSync(); closeSync(); render(); return; }
    if (e.target.closest("#logPrev")) { logWeek = addDays(logWeek, -7); render(); return; }
    if (e.target.closest("#logNext")) { logWeek = addDays(logWeek, 7); render(); return; }
    const el = e.target.closest("[data-id]");
    if (el) { const t = findTask(el.dataset.id); if (t) toggle(selected, t, +el.dataset.box || 0); return; }
    const day = e.target.closest(".day");
    if (day) { selected = day.dataset.date; render(); }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".task[data-id]")) { e.preventDefault(); e.target.click(); }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && cfg && !editing) { selected = null; logWeek = null; ticks = load(); logs = loadLogs(); sync = loadSync(); render(); runSync(false); }
  });
  $("syncForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, url = f.url.value.trim(), pass = f.pass.value.trim();
    if (!/^https:\/\/\S+$/.test(url)) { f.url.focus(); return; }
    if (url !== sync.url) sync = { applied: sync.applied }; // new helper: keep what was already applied
    sync.url = url; sync.pass = pass; sync.err = ""; sync.last = 0;
    saveSync(); closeSync(); runSync(true);
  });
  $("logForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, v = (n) => f[n].value.trim().slice(0, 200);
    writeLog({ dist: v("dist"), dur: v("dur"), feel: f.dataset.feel || "", note: v("note") });
  });
  $("logDlg").addEventListener("close", () => { editing = null; });
  $("logChips").innerHTML = FEELS.map((f) => `<button type="button" class="chip" data-feel="${f}" aria-pressed="false">${f}</button>`).join("");

  // ---------- boot ----------
  fetch("tasks.json", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => { cfg = data; ticks = load(); logs = loadLogs(); sync = loadSync(); render(); runSync(false); })
    .catch((err) => { $("list").innerHTML = `<div class="err">Couldn't load tasks.json (${esc(err.message)}).</div>`; });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
