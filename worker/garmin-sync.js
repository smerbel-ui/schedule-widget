// Garmin sync helper for Training Ticks: a free Cloudflare Worker.
//
// Holds your Garmin Personal API key (so it never sits in the public web app), swaps it for a
// short-lived token, reads your recent Garmin activities and hands the app a small, tidy list.
//
// Settings (Cloudflare → your Worker → Settings → Variables and Secrets):
//   GARMIN_API_KEY   secret  Garmin Connect → Settings → Personal API → Create
//   APP_PASSCODE     secret  any long phrase; you type the same one into the app once
//   ALLOWED_ORIGINS  text    where the app lives, e.g. https://smerbel-ui.github.io (comma-separate several)
//
// Routes (all need the header  Authorization: Bearer <APP_PASSCODE>):
//   GET /activities?since=YYYY-MM-DD   recent activities, newest first
//   GET /raw                           first two activities exactly as Garmin sends them (for debugging)

const BASE = "https://personal.connectapi.garmin.com";
const TOKEN_URL = BASE + "/personalapitoken-service/personal-api/personal-api-key/token";
const LIST_URL = BASE + "/activitylist-service/activities/search/activities";

let cached = null; // { token, exp } kept while this Worker instance is warm

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
    const cors = {
      "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0] || "null",
      "Access-Control-Allow-Headers": "Authorization",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    const json = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "GET") return json({ error: "GET only" }, 405);
    if (!env.GARMIN_API_KEY || !env.APP_PASSCODE) return json({ error: "Helper not set up yet: add GARMIN_API_KEY and APP_PASSCODE." }, 500);
    if (!same(req.headers.get("Authorization") || "", "Bearer " + env.APP_PASSCODE)) return json({ error: "Wrong passcode." }, 401);

    const url = new URL(req.url);
    try {
      if (url.pathname === "/raw") {
        const list = await listActivities(env, null);
        return json(list.slice(0, 2));
      }
      if (url.pathname === "/activities") {
        const since = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("since") || "") ? url.searchParams.get("since") : null;
        const list = (await listActivities(env, since)).map(tidy).filter((a) => a.id && a.date && (!since || a.date >= since));
        return json({ activities: list });
      }
      return json({ ok: true, routes: ["/activities?since=YYYY-MM-DD", "/raw"] });
    } catch (err) {
      return json({ error: String(err.message || err) }, err.status === 401 ? 502 : 500);
    }
  },
};

// Constant-time-ish string compare so the passcode can't be guessed by timing.
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function token(env, fresh) {
  if (!fresh && cached && cached.exp > Date.now()) return cached.token;
  const res = await fetch(TOKEN_URL, { method: "POST", headers: { Authorization: "ApiKey " + env.GARMIN_API_KEY, Accept: "application/json" } });
  const text = await res.text();
  if (!res.ok) {
    const e = new Error(res.status === 401 || res.status === 403
      ? "Garmin rejected the API key (expired or mistyped?). Make a new one in Garmin Connect → Settings → Personal API."
      : `Garmin token request failed (${res.status}).`);
    e.status = res.status;
    throw e;
  }
  // Garmin's docs don't pin down the body: accept JSON {access_token|token|accessToken, expires_in} or a bare token.
  let tok = text.trim().replace(/^"|"$/g, ""), ttl = 50 * 60;
  try {
    const j = JSON.parse(text);
    if (j && typeof j === "object") {
      tok = j.access_token || j.accessToken || j.token || j.value || tok;
      if (+j.expires_in > 0) ttl = Math.max(60, +j.expires_in - 300);
    }
  } catch { /* bare token */ }
  cached = { token: tok, exp: Date.now() + ttl * 1000 };
  return tok;
}

async function listActivities(env, since) {
  const get = async (withDate, fresh) => {
    const q = new URLSearchParams({ start: "0", limit: "40" });
    if (withDate && since) q.set("startDate", since);
    return fetch(LIST_URL + "?" + q, { headers: { Authorization: "Bearer " + (await token(env, fresh)), Accept: "application/json" } });
  };
  let res = await get(true, false);
  if (res.status === 401) res = await get(true, true);      // token went stale: get a new one once
  if (res.status === 400 && since) res = await get(false, false); // date filter not accepted: filter here instead
  if (!res.ok) throw new Error(`Garmin activity list failed (${res.status}).`);
  const body = await res.json();
  return Array.isArray(body) ? body : body.activityList || body.activities || body.results || [];
}

// Reduce one Garmin activity to what the app needs. Handles both Garmin Connect-style
// (activityId, startTimeLocal, activityType.typeKey, duration) and Health API-style field names.
function tidy(a) {
  const type = String((a.activityType && (a.activityType.typeKey || a.activityType)) || a.activityTypeKey || a.sportType || a.type || "").toLowerCase();
  let date = String(a.startTimeLocal || a.startTimeLocalString || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) && a.startTimeInSeconds) {
    date = new Date((a.startTimeInSeconds + (a.startTimeOffsetInSeconds || 0)) * 1000).toISOString().slice(0, 10);
  }
  const num = (...v) => { for (const x of v) if (x != null && isFinite(+x) && +x > 0) return Math.round(+x); return 0; };
  return {
    id: String(a.activityId ?? a.summaryId ?? a.id ?? ""),
    date,
    type,
    name: String(a.activityName || a.name || "").slice(0, 80),
    meters: num(a.distance, a.distanceInMeters),
    seconds: num(a.movingDuration, a.duration, a.durationInSeconds, a.elapsedDuration),
    hr: num(a.averageHR, a.averageHeartRate, a.averageHeartRateInBeatsPerMinute),
  };
}
