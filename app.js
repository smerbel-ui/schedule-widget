(() => {
  "use strict";

  const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const STORE_KEY = "ticks.v1";
  const CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>';

  let cfg = null;
  let selected = null; // YYYY-MM-DD shown in the list

  // ---------- dates (all as YYYY-MM-DD strings, computed in the plan timezone) ----------
  const todayStr = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: cfg.timezone || "Australia/Brisbane" }).format(new Date());
  const toDate = (s) => new Date(s + "T00:00:00Z");
  const toStr = (d) => d.toISOString().slice(0, 10);
  const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return toStr(d); };
  const dayIdx = (s) => (toDate(s).getUTCDay() + 6) % 7; // Mon = 0
  const mondayOf = (s) => addDays(s, -dayIdx(s));
  const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);

  // ---------- storage ----------
  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
  }
  function save(data) {
    // keep roughly a year of history for the streak
    const cutoff = addDays(todayStr(), -400);
    for (const k of Object.keys(data)) if (k < cutoff || !Object.keys(data[k]).length) delete data[k];
    try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* private mode: ticks last this session */ }
  }
  let ticks = {};

  // ---------- plan lookups ----------
  function phaseFor(date) {
    const ps = cfg.phases || [];
    return ps.find((p) => date >= p.start && date <= p.end)
      || (ps.length && date < ps[0].start ? ps[0] : ps[ps.length - 1]);
  }
  function tasksFor(date) {
    const p = phaseFor(date);
    const list = (p && (p.tasks || cfg.templates[p.template])) || [];
    const key = DAY_KEYS[dayIdx(date)];
    return list.filter((t) => t.days.includes(key));
  }
  const stateOf = (date, id) => (ticks[date] || {})[id] || null;
  const isClosed = (date, id) => stateOf(date, id) !== null; // done or rest

  function setState(date, id, value) {
    const day = ticks[date] || (ticks[date] = {});
    if (value) day[id] = value; else delete day[id];
    save(ticks);
    render();
  }

  // ---------- stats ----------
  function weekCounts(monday) {
    const out = {};
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      for (const t of tasksFor(d)) {
        const g = out[t.group || "tasks"] || (out[t.group || "tasks"] = { done: 0, total: 0 });
        g.total++;
        if (isClosed(d, t.id)) g.done++;
      }
    }
    return out;
  }

  // Streak = consecutive days where every training task is ticked or marked rest.
  // Days with no training count as kept. Today only adds once it's complete; it never breaks the streak.
  function streak() {
    const today = todayStr();
    const start = cfg.planStart || "2000-01-01";
    const kept = (d) => tasksFor(d).filter((t) => (t.group || "training") === "training").every((t) => isClosed(d, t.id));
    let n = kept(today) ? 1 : 0;
    for (let d = addDays(today, -1); d >= start; d = addDays(d, -1)) {
      if (!kept(d)) break;
      n++;
      if (n > 1000) break;
    }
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
    const wk = cfg.planStart ? Math.floor(daysBetween(cfg.planStart, monday) / 7) + 1 : null;

    $("phase").textContent = [wk && wk > 0 ? "W" + wk : null, p && p.name].filter(Boolean).join(" · ");
    const sel = toDate(selected);
    $("title").textContent = selected === today ? "Today"
      : DAY_NAMES[dayIdx(selected)] + " " + sel.getUTCDate() + " " + sel.toLocaleString("en-AU", { month: "short", timeZone: "UTC" });

    // stats
    const c = weekCounts(monday);
    const fmt = (g) => (g ? g.done + "/" + g.total : "–");
    $("sTrain").textContent = fmt(c.training);
    $("sStudy").textContent = fmt(c.study);
    $("sStreak").textContent = String(streak());

    // week strip
    let wh = "";
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      const ts = tasksFor(d);
      const done = ts.filter((t) => isClosed(d, t.id)).length;
      const pct = ts.length ? Math.round((done / ts.length) * 100) : 0;
      const cls = ["day", d === today && "today", d === selected && "sel", ts.length && done === ts.length && "full"].filter(Boolean).join(" ");
      wh += `<button class="${cls}" data-date="${d}" aria-label="${DAY_NAMES[i]} ${done} of ${ts.length} done">
        <div class="dn">${DAY_NAMES[i]}</div><div class="dd">${toDate(d).getUTCDate()}</div>
        <div class="bar"><i style="width:${pct}%"></i></div></button>`;
    }
    $("week").innerHTML = wh;

    // task list for selected day
    const ts = tasksFor(selected);
    let lh = "";
    let lastGroup = null;
    for (const t of ts) {
      const g = t.group || "tasks";
      if (g !== lastGroup) { lh += `<div class="group">${esc(g)}</div>`; lastGroup = g; }
      const st = stateOf(selected, t.id);
      lh += `<div class="task ${st || ""}" role="button" tabindex="0" data-id="${esc(t.id)}" aria-pressed="${st === "done"}">
        <span class="box">${CHECK}</span>
        <span class="txt"><div class="ttl">${esc(t.title)}</div>${t.note ? `<div class="note">${esc(t.note)}</div>` : ""}</span>
        ${t.droppable && st !== "done" ? `<button class="restbtn" data-rest="${esc(t.id)}">${st === "rest" ? "Undo" : "Rest"}</button>` : ""}
      </div>`;
    }
    $("list").innerHTML = lh || '<div class="empty">Nothing scheduled.</div>';

    // next race
    const next = (cfg.races || []).filter((r) => r.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    if (next) {
      const dleft = daysBetween(today, next.date);
      $("race").innerHTML = `<b>${esc(next.name)}</b> in ${dleft === 0 ? "— today" : Math.floor(dleft / 7) + "w " + (dleft % 7) + "d"} · goal ${esc(next.goal || "")}${next.note ? " · " + esc(next.note) : ""}`;
    } else $("race").textContent = "";

    $("rules").innerHTML = (cfg.rules || []).map((r) => `<li>${esc(r)}</li>`).join("");
  }

  // ---------- events ----------
  document.addEventListener("click", (e) => {
    const rest = e.target.closest("[data-rest]");
    if (rest) {
      e.stopPropagation();
      const id = rest.dataset.rest;
      setState(selected, id, stateOf(selected, id) === "rest" ? null : "rest");
      return;
    }
    const task = e.target.closest(".task");
    if (task) {
      const id = task.dataset.id;
      setState(selected, id, stateOf(selected, id) ? null : "done");
      if (navigator.vibrate) navigator.vibrate(8);
      return;
    }
    const day = e.target.closest(".day");
    if (day) { selected = day.dataset.date; render(); }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("task")) { e.preventDefault(); e.target.click(); }
  });
  // roll over to the new day / week when reopened
  document.addEventListener("visibilitychange", () => { if (!document.hidden && cfg) { selected = null; ticks = load(); render(); } });

  // ---------- boot ----------
  fetch("tasks.json", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => { cfg = data; ticks = load(); render(); })
    .catch((err) => { $("list").innerHTML = `<div class="err">Couldn't load tasks.json (${esc(err.message)}).</div>`; });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
