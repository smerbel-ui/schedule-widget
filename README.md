# schedule-widget

Tick-off widget for Sam's weekly training and study. Untimed, minimal, works offline.

| Piece | What it does |
|---|---|
| `index.html` + `app.js` | The app. Today's tasks as tick boxes, week strip, weekly counts, streak, next race, rules. |
| `tasks.json` | All plan data: phases, task templates, races, rules. Edit this, not the code. |
| `sw.js`, `manifest.webmanifest`, icons | Offline + "Add to Home Screen" support. |
| `scriptable/TrainingTicks.js` | Optional iOS home-screen widget (Scriptable app). Shows today's sessions; tap opens the app. |

## How it behaves
- **Today** is worked out in Australia/Brisbane time. No clock times anywhere.
- **Tap a task** to tick it. Tap again to untick.
- **Tap a day** in the week strip to tick or check another day (e.g. catch up a missed tick).
- **Rest** button on droppable tasks (Friday run) marks it as a deliberate rest day. Counts as kept.
- **Weekly reset**: counts and the week strip cover Mon-Sun only; a new Monday starts at 0. History is kept for the streak.
- **Training x/7 · Study x/10**: ticks this week out of scheduled items.
- **Day streak**: consecutive days where the training session was ticked or rested. Study does not break it. An unfinished today never breaks it.
- Ticks are stored on the phone (`localStorage`). Nothing is sent anywhere. No reminders or alarms.

## Install on iPhone
1. Host the folder. Easiest: GitHub repo → **Settings → Pages** → Deploy from branch → `main` / root.
   Site will be at `https://<username>.github.io/schedule-widget/`.
2. Open that URL in **Safari** → Share → **Add to Home Screen**. Open it from the home-screen icon from then on (ticks are stored per-app, so stick to the icon).

### Optional: home-screen widget
1. Install **Scriptable** (free) from the App Store.
2. New script → paste `scriptable/TrainingTicks.js` → set `APP_URL` to the URL above.
3. Long-press home screen → add a **Scriptable** widget (small or medium) → Edit widget → Script: TrainingTicks.

iOS widgets can't tick items or read the app's storage, so the widget is a glance-and-tap launcher.

## Changing the plan (no code changes)
In `tasks.json`:
- **Add a template** under `templates`, e.g. `"marathonBuild": [ ... ]`.
- **Point a phase at it**: `{ "name": "Marathon build", ..., "template": "marathonBuild" }`.
  A phase can also hold its own `"tasks": [ ... ]` instead of a template.
- Task fields: `id` (unique, keep stable so ticks stick), `days` (`mon`…`sun`), `title`, `note`,
  `group` (`training` or `study`; other names show as their own section), `droppable` (adds Rest button).
- Phases are dated `start`/`end` (inclusive, Mon-Sun). The right one is picked automatically.

Example: add 100 pages of reading on Sunday:
```json
{ "id": "reading", "days": ["sun"], "title": "Reading: 100 pages this week", "group": "study" }
```

## Open items
- Confirm IRONMAN 70.3 Sunshine Coast date (assumed Sun 12 Sep 2027) on ironman.com, then fix `races` in `tasks.json`.
- Marathon and tune-up half: event and registration.
- Weekend start times: currently untimed.
- Sync back to Apple Reminders: currently standalone.
