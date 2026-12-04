# schedule-widget

Tick-off widget for Sam's weekly training and study. Untimed, minimal, works offline.

| Piece | What it does |
|---|---|
| `index.html` + `app.js` | The app. Today's tasks as tick boxes, week strip, weekly counts, streak, training log, next race, rules. |
| `tasks.json` | All plan data: phases, task templates, races, rules. Edit this, not the code. |
| `sw.js`, `manifest.webmanifest`, icons | Offline + "Add to Home Screen" support. |
| `scriptable/TrainingTicks.js` | Optional iOS home-screen widget (Scriptable app). Shows today's fixed sessions; tap opens the app. |

## How it behaves
- **Today** is worked out in Australia/Brisbane time. No clock times anywhere.
- **Everything shows every day**: habits, today's fixed sessions, weekly items (Swim ☐☐, Run ☐☐, family call, reading) and open milestones.
- **Tap a task** to tick it. Tap again to untick. Weekly items have one box per session; tap any day.
- **Tap a day** in the week strip to tick or check another day.
- **Done today x/y**: one total for the day shown.
- **Day streak**: consecutive days where every task marked `"streak": true` that day is ticked (now: phone limit + that day's lift / long ride / long run). An unfinished today never breaks it.
- **Weekly reset**: weekly boxes and the week strip start fresh each Monday. Milestones stay until ticked, showing the due date (red when overdue).
- **Training notes**: training items (swim, bike, run, lift, spin) have a ✎ button. Add any of distance, duration,
  how it felt (Easy / Good / Hard / Rough) and a free note. All optional, no clock times. Saving a note for an
  unticked session ticks it. The note shows under the item in green.
- **Training log** (below the list): this week's completed sessions, day by day, with their notes, plus
  sessions done / planned and the day streak. A green dot marks days the streak was kept. Upcoming days show
  what's planned (dashed). ‹ › flips to earlier weeks; tap a session to edit its note.
  Swim/run ticks made before this update count for the week but show under "Any day".
- Which items get notes: anything in `"group": "training"`. Add `"log": true` to any other task (or `"log": false` to turn it off).
- Ticks and notes are stored on the phone (`localStorage`). Nothing is sent anywhere. No reminders or alarms.

## Install on iPhone
1. Host the folder. Easiest: GitHub repo → **Settings → Pages** → Deploy from branch → `main` / root.
   Site will be at https://smerbel-ui.github.io/schedule-widget/.
2. Open that URL in **Safari** → Share → **Add to Home Screen**. Open it from the home-screen icon from then on (ticks are stored per-app, so stick to the icon).

### Optional: home-screen widget
1. Install **Scriptable** (free) from the App Store.
2. New script → paste `scriptable/TrainingTicks.js` (`APP_URL` is already set).
3. Long-press home screen → add a **Scriptable** widget (small or medium) → Edit widget → Script: TrainingTicks.

iOS widgets can't tick items or read the app's storage, so the widget is a glance-and-tap launcher.

## Changing the plan (no code changes)
In `tasks.json`:
- **Add a template** under `templates`, e.g. `"marathonBuild": [ ... ]`.
- **Point a phase at it**: `{ "name": "Marathon build", ..., "template": "marathonBuild" }`.
  A phase can also hold its own `"tasks": [ ... ]` instead of a template.
- Task kinds (pick one):
  - **Day task**: `"days": ["mon", ...]` — shows on those weekdays.
  - **Weekly**: `"weekly": 2` — shows every day with 2 boxes to tick across the week.
  - **Milestone**: `"due": "2026-12-18"` — shows every day until ticked.
- Other fields: `id` (unique, keep stable so ticks stick), `title`, `note`, `group` (section heading, in file order),
  `streak: true` (counts toward the streak), `from` / `until` dates (e.g. Italian class `"from": "2027-02-08"`).
- Phases are dated `start`/`end`. The right one is picked automatically; after the last phase ends it keeps using the last one.

Example: add a weekly cookbook recipe:
```json
{ "id": "recipe", "weekly": 1, "title": "New cookbook recipe", "group": "this week" }
```

## Open items
- Confirm IRONMAN 70.3 Sunshine Coast date (assumed Sun 12 Sep 2027) on ironman.com, then fix `races` in `tasks.json`.
- Marathon and tune-up half: event and registration.
- Weekend start times: currently untimed.
- Sync back to Apple Reminders: currently standalone.
