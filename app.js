(() => {
  "use strict";

  const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const STORE_KEY = "ticks.v1";
  const CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>';

  let cfg = null;
  let selected = null; // YYYY-MM-DD shown in the list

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
  // ticks = { "YYYY-MM-DD": {id: "done"}, "w:<monday>": {id: count}, "once": {id: "YYYY-MM-DD done"} }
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
  let ticks = {};
  const bucket = (k) => ticks[k] || (ticks[k] = {});

  // ---------- plan ----------
  function phaseFor(date) {
    const ps = cfg.phases || [];
    return ps.find((p) => date >= p.start && date <= p.end)
      || (ps.length && date < ps[0].start ? ps[0] : ps[ps.length - 1]);
  }
  const kindOf = (t) => (t.due ? "once" : t.weekly ? "weekly" : "day");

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
      b[t.id] = box < c ? c - 1 : Math.min(c + 1, t.weekly);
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

  // ---------- stats ----------
  function dayTotals(date) {
    const items = itemsFor(date);
    return { done: items.filter((t) => isDone(date, t)).length, total: items.length };
  }
  // Streak = consecutive days where every "streak" task scheduled that day is ticked.
  // An unfinished today never breaks it.
  function streak() {
    const today = todayStr();
    const kept = (d) => itemsFor(d).filter((t) => t.streak).every((t) => isDone(d, t));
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

      if (k === "weekly" && t.weekly > 1) {
        const c = weekCount(selected, t);
        let boxes = "";
        for (let i = 0; i < t.weekly; i++)
          boxes += `<button class="box mini ${i < c ? "on" : ""}" data-id="${esc(t.id)}" data-box="${i}" aria-label="${esc(t.title)} ${i + 1}">${CHECK}</button>`;
        lh += `<div class="task multi ${done ? "done" : ""}">
          <span class="txt"><div class="ttl">${esc(t.title)} <span class="cnt">${c}/${t.weekly} this week</span></div>${note ? `<div class="note">${note}</div>` : ""}</span>
          <span class="boxes">${boxes}</span></div>`;
      } else {
        lh += `<div class="task ${done ? "done" : ""}" role="button" tabindex="0" data-id="${esc(t.id)}" data-box="0" aria-pressed="${done}">
          <span class="box">${CHECK}</span>
          <span class="txt"><div class="ttl">${esc(t.title)}</div>${note ? `<div class="note">${note}</div>` : ""}</span></div>`;
      }
    }
    $("list").innerHTML = lh || '<div class="empty">Nothing scheduled.</div>';

    const next = (cfg.races || []).filter((r) => r.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    if (next) {
      const d = daysBetween(today, next.date);
      $("race").innerHTML = `<b>${esc(next.name)}</b> in ${d === 0 ? "— today" : Math.floor(d / 7) + "w " + (d % 7) + "d"}${next.goal ? " · goal " + esc(next.goal) : ""}${next.note ? " · " + esc(next.note) : ""}`;
    } else $("race").textContent = "";
    $("rules").innerHTML = (cfg.rules || []).map((r) => `<li>${esc(r)}</li>`).join("");
    renderCheckin(today);
  }


  // ---------- weight check-in ----------
  // weights = { "<monday>": { kg: 82.4, waist: 88, date: "YYYY-MM-DD" } }  (one entry per week)
  const W_KEY = "weights.v1";
  let weights = {};
  let ciEdit = false;
  let ciMetric = "kg";
  function loadWeights() {
    try { return JSON.parse(localStorage.getItem(W_KEY)) || {}; } catch { return {}; }
  }
  function saveWeights() {
    try { localStorage.setItem(W_KEY, JSON.stringify(weights)); } catch { /* private mode */ }
  }
  const num = (v) => { const n = parseFloat(String(v).replace(",", ".")); return isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null; };
  const fmt = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const delta = (a, b, unit) => {
    if (a == null || b == null) return "";
    const d = Math.round((a - b) * 10) / 10;
    if (!d) return `<small>±0</small>`;
    return `<small class="${d > 0 ? "up" : "down"}">${d > 0 ? "+" : "−"}${fmt(Math.abs(d))}${unit}</small>`;
  };

  function chartSvg(rows, key, unit) {
    const pts = rows.filter((r) => r[key] != null);
    if (pts.length < 2) return `<p class="ci-empty">${pts.length ? "Trend shows after your second check-in." : "No " + (key === "kg" ? "weight" : "waist") + " entries yet."}</p>`;
    const W = 320, H = 130, L = 34, R = 8, T = 10, B = 22;
    const vals = pts.map((r) => r[key]);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = Math.max(0.5, (hi - lo) * 0.15); lo -= pad; hi += pad;
    const first = rows[0].week, span = Math.max(1, daysBetween(first, rows[rows.length - 1].week));
    const x = (w) => L + (daysBetween(first, w) / span) * (W - L - R);
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    let g = "";
    for (let i = 0; i <= 2; i++) {
      const v = lo + ((hi - lo) * i) / 2, yy = y(v).toFixed(1);
      g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text x="${L - 6}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${fmt(v)}</text>`;
    }
    const lbl = (r, anchor) => `<text x="${x(r.week).toFixed(1)}" y="${H - 4}" text-anchor="${anchor}">${toDate(r.week).getUTCDate()} ${toDate(r.week).toLocaleString("en-AU", { month: "short", timeZone: "UTC" })}</text>`;
    g += lbl(pts[0], "start") + lbl(pts[pts.length - 1], "end");
    const path = pts.map((r, i) => (i ? "L" : "M") + x(r.week).toFixed(1) + " " + y(r[key]).toFixed(1)).join(" ");
    const dots = pts.map((r, i) => `<circle class="pt${i === pts.length - 1 ? " last" : ""}" cx="${x(r.week).toFixed(1)}" cy="${y(r[key]).toFixed(1)}" r="${i === pts.length - 1 ? 4 : 3}"><title>${shortDate(r.date)}: ${fmt(r[key])} ${unit}</title></circle>`).join("");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${key === "kg" ? "Weight" : "Waist"} trend, ${pts.length} weeks">${g}<path class="ln" d="${path}"/>${dots}</svg>`;
  }

  function renderCheckin(today) {
    const c = cfg.checkin || {};
    const day = DAY_KEYS.indexOf(c.day || "mon");
    const weeksShown = c.weeks || 12;
    const monday = mondayOf(today);
    const cur = weights[monday];
    const rows = Object.keys(weights).sort()
      .filter((w) => w >= addDays(monday, -7 * (weeksShown - 1)) && w <= monday)
      .map((w) => ({ week: w, ...weights[w] }));
    const prev = Object.keys(weights).sort().filter((w) => w < monday).pop();
    const last = prev ? weights[prev] : null;

    let status;
    if (cur) status = `Logged ${shortDate(cur.date)}`;
    else if (dayIdx(today) === day) status = `<span class="overdue">Due today</span>`;
    else if (dayIdx(today) > day) status = `<span class="overdue">Due ${DAY_NAMES[day]}</span>`;
    else status = `Due ${DAY_NAMES[day]}`;

    let h = `<div class="ci-head"><h2>Weight check-in</h2><div class="note">${status}</div></div>`;
    if (!cur || ciEdit) {
      const v = cur || {};
      h += `<form class="ci-form" id="ciForm" autocomplete="off">
        <label>Weight (kg)<input name="kg" inputmode="decimal" enterkeyhint="done" placeholder="${last ? fmt(last.kg) : "kg"}" value="${v.kg != null ? fmt(v.kg) : ""}" required></label>
        <label>Waist (cm)<input name="waist" inputmode="decimal" enterkeyhint="done" placeholder="optional" value="${v.waist != null ? fmt(v.waist) : ""}"></label>
        <button class="btn" type="submit">Save</button></form>`;
    } else {
      h += `<div class="ci-now">
        <div class="stat"><b>${fmt(cur.kg)} ${delta(cur.kg, last && last.kg, "")}</b><span>kg${last ? " · vs last" : ""}</span></div>
        <div class="stat"><b>${cur.waist != null ? fmt(cur.waist) : "–"} ${delta(cur.waist, last && last.waist, "")}</b><span>waist cm</span></div>
        <button class="btn ghost" type="button" data-ci="edit">Edit</button></div>`;
    }
    const hasWaist = rows.some((r) => r.waist != null);
    if (!hasWaist) ciMetric = "kg";
    if (rows.length) {
      if (hasWaist) h += `<div class="ci-tabs"><button type="button" data-ci="kg" class="${ciMetric === "kg" ? "on" : ""}">Weight</button><button type="button" data-ci="waist" class="${ciMetric === "waist" ? "on" : ""}">Waist</button></div>`;
      else h += `<div class="ci-tabs"></div>`;
      h += chartSvg(rows, ciMetric, ciMetric === "kg" ? "kg" : "cm");
      const withKey = rows.filter((r) => r[ciMetric] != null);
      if (withKey.length >= 2) {
        const a = withKey[0], b = withKey[withKey.length - 1];
        h += `<p class="ci-empty">${delta(b[ciMetric], a[ciMetric], ciMetric === "kg" ? " kg" : " cm") || "No change"} over ${Math.round(daysBetween(a.week, b.week) / 7)} weeks</p>`;
      }
    }
    // keep anything typed but not yet saved when the rest of the page re-renders
    const old = document.getElementById("ciForm");
    const typed = old && { kg: old.kg.value, waist: old.waist.value };
    $("checkin").innerHTML = h;
    const nf = document.getElementById("ciForm");
    if (typed && nf) { nf.kg.value = typed.kg; nf.waist.value = typed.waist; }
  }

  document.addEventListener("submit", (e) => {
    if (e.target.id !== "ciForm") return;
    e.preventDefault();
    const f = e.target, today = todayStr();
    const kg = num(f.kg.value), waist = num(f.waist.value);
    if (kg == null) { f.kg.focus(); return; }
    weights[mondayOf(today)] = { kg, ...(waist != null ? { waist } : {}), date: today };
    saveWeights();
    ciEdit = false;
    if (document.activeElement) document.activeElement.blur();
    render();
    if (navigator.vibrate) navigator.vibrate(8);
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ci]");
    if (!b) return;
    const a = b.dataset.ci;
    if (a === "edit") { ciEdit = true; $("checkin").innerHTML = ""; } else ciMetric = a;
    render();
    if (a === "edit") { const i = document.querySelector("#ciForm input"); if (i) i.focus(); }
  });

  // ---------- events ----------
  const findTask = (id) => itemsFor(selected).find((t) => t.id === id);
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-id]");
    if (el) { const t = findTask(el.dataset.id); if (t) toggle(selected, t, +el.dataset.box || 0); return; }
    const day = e.target.closest(".day");
    if (day) { selected = day.dataset.date; render(); }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".task[data-id]")) { e.preventDefault(); e.target.click(); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && cfg) { selected = null; ticks = load(); weights = loadWeights(); render(); } });

  // ---------- boot ----------
  fetch("tasks.json", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => { cfg = data; ticks = load(); weights = loadWeights(); render(); })
    .catch((err) => { $("list").innerHTML = `<div class="err">Couldn't load tasks.json (${esc(err.message)}).</div>`; });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
