# S&C Program

Mobile-first web app for imported training plans and the built-in 8-week strength & conditioning program for wrestling and grappling (Charles Allan Price's method): what's on today, set-by-set logging with RPE and the daily traffic light, Charles' YouTube videos for every exercise, progress charts, and a weekly review written by a Groq-powered coach agent.

> This repo used to hold ControlGastos. The last version of that app is [commit `35c7182`](https://github.com/polhidalgo/controlgastos/tree/35c7182).

## Stack

- Next.js 15 (App Router, server actions) + React 19 + Tailwind 4
- Neon Postgres (project `sc-program`, Sydney) via Drizzle ORM (`neon-http`)
- Groq (`openai/gpt-oss-120b`, falling back to `llama-3.3-70b-versatile`) for the weekly review
- Vercel (region `syd1`), weekly schedule in `vercel.json`

## How it works

| Page | What it does |
|---|---|
| `/` Today | Current program week, today's session from the template (Mon A, Wed B, Fri C, Sat conditioning, Tue/Thu mat), catch-up for missed days |
| `/session/[week]/[day]` | Logger: traffic light + CMJ + bodyweight, sets (kg / reps / RPE / ✓), target loads from % × 1RM, last time + progression hint, rest timer, notes, ⇄ swap, session RPE |
| `/conditioning/[week]` | The week's energy-system session (main / alternative / optional) and its log |
| `/mat` | Quick mat-session log (type, minutes, RPE), with the heart-rate panel for imported workouts |
| `/import` | Upload a Zepp `.fit` export (mat or conditioning) |
| `/program`, `/guide` | Active plan overview and the program rules, mesocycles, standards, protocols |
| `/progress` | 1RMs and Charles' standards, e1RM per lift, weekly load (RPE × min), jump contacts vs plan, CMJ and bodyweight |
| `/review` | Preview, generate, read prior versions and manage Sunday reviews |
| `/programs` | Import, check, schedule, cancel and export programs |
| `/settings` | Start date, bodyweight, max HR and 1RMs (with where each auto-raised one came from) |

The program itself is static data in `lib/program-data.json` (392 exercise rows, translated from the original workbook by `scripts/extract_program.py`). Everything logged lives in Postgres.

**1RMs that only go up** (`lib/one-rm.ts`): eight 1RMs — back squat, deadlift, bench, hang power snatch, hang power clean, power clean, weighted pull-up (kg added) and Bulgarian split squat (kg per hand). The 1RM in force is the higher of the number typed in Settings and the best estimate from done sets of the exact lift (paused squat/bench count; front squat, trap bar or dumbbell variants don't). Strength lifts: Epley on reps + reps in reserve (10 − RPE, at most 3; no RPE = max effort). Weightlifting: reps only, complexes count as singles. Pull-ups: on bodyweight + added load. A weaker set never lowers a 1RM. Typing a different number in Settings makes it the new base and stores the time in `settings.one_rm_since`: sets saved before it stop counting (to undo a wrong entry or a swapped exercise). The session page uses the 1RMs from before that session, so its own targets don't move while logging, and shows "↑ New … 1RM" when a set beats them. Charles' standards (2×BW squat/deadlift, 1.5×BW bench, +50% BW pull-up ×5, 40–50% BW per hand Bulgarian ×8, 1–1.5×BW clean) are measured from these 1RMs on Progress and Guide, and the weekly review gets the 1RMs at the start of the week, the ones raised during it and the standards.

**Program file (standard .xlsx format)**: `lib/program-format/` defines a program independently of the app's code (`definition.ts`) and the template layout (`sheets.ts`): Program, Sessions, Schedule, Phases, Weeks, Exercises (one row per exercise × session × week; Week accepts `1-3` or `1,2,5`; Type = Warm-up / Weightlifting / Main / Jump / Power / Accessory drives load tracking, main-lift charts, traffic-light cuts and contacts), Lifts, Standards, Conditioning, Protocols, Guide, plus Instructions (Spanish) and Lists for the dropdowns. `xlsx-write.ts` writes it (ExcelJS); `xlsx-read.ts` reads and validates it (English or Spanish headers; every problem with its sheet/row/column). `current.ts` expresses the running program in that format; `progression.ts` adds the read-only Progression sheet (summary, 1RM at start/now and best e1RM per week with an Improved/Maintained/Dropped verdict, standards, week by week, every loaded exercise first vs last, notes & swaps) and the Set log / Session log sheets. Program page → "Export program + progress" (`GET /api/program/export`) or "Blank template" (`?blank=1`). `npx tsx scripts/program-format.test.ts` checks the round trip (current program → .xlsx → identical), that the format carries what the app derives today, and that broken files are refused with their row.

**⇄ Swap**: each exercise in the logger has a Swap button. The sheet offers your earlier swaps, the same block of the program, every program exercise, or a name you type. A swap keeps the slot's sets × reps × RPE and is stored in `exercise_swaps` (session, planned slot key, real name); the slot's `set_logs.exercise_name` carries the real name too, so "last time", 1RMs, Progress charts and the review follow the exercise really done (Undo renames them back). The % target stays only if the new exercise is on the same 1RM. Next week the same planned exercise offers "Swap again". Swaps go through the offline queue like the rest (`swap` op in `/api/sync`). The weekly review shows "SWAPPED: planned X → did Y" and compares Y with Y.

**Offline in the gym**

Open Today with signal once after updating the app. The service worker caches Today and the week's strength sessions under the active program ID. Mat, conditioning, import and review require a connection. Editing a strength session stores each change in IndexedDB. Open any signed-in screen to resume syncing. The app also checks on reconnect, when returning to the foreground and every 30 seconds while pending. Closing the app suspends these retries.

- Each write includes its program, week, day, session ID, operation ID and original value. The server checks that the exercise belongs to the session, locks the session and compares that value in the same database transaction. A repeated write of the current value does not change timestamps. Late writes remain with their original program, including after it is archived.
- The sender freezes each attempted payload until an explicit receipt arrives. It sends at most 24 operations per batch. The session start must be acknowledged before its child edits. Finish waits for every other edit on that session. Rejected edits stay available for correction, review or download. Only acknowledged records expire from the local journal after 36 hours. A storage warning means to keep the tab open until sync finishes.
- On conflict, compare the server and device versions. You can combine disjoint changes to a set, such as a new weight on one phone and a new RPE on another. If both devices changed the same field, choose the version to keep. A competing start requires confirmation before pending edits can join the existing session. Online deletion also verifies the session still matches the visible data.
- **Upgrading from the old queue.** A pre-update tab cannot send unscoped edits to the new API. Close old tabs and reopen online. The recovery panel lets you download earlier pending entries and known invalid notes or sets for manual review. Older records lack an original value and program ID. Check them against the original program and copy any missing data before clearing the local records. The download is a recovery aid and may contain personal notes. No database migration is required.

Run `npm run test:sync` on Node 24 after `npm ci`. The tests use fake-indexeddb and a local PGlite database created from the SQL migrations. The Neon transport is simulated locally. No external database credentials are required.

**CMJ from video**: the 📹 button next to CMJ (start card, or the chip in the session bar) opens a sheet that steps through a video frame by frame, all in the browser (the clip never leaves the phone). Mark take-off and landing; height = g·t²/8 from the flight time (the My Jump method). `lib/video-frames.ts` reads the MOV/MP4 frame table (only the `moov` box: stts, ctts, edit list) so each step lands on exactly one frame. iOS hands a Slo-mo clip to Safari as a 30 fps file with the slow part stretched, so with "Slo-mo 240/120" picked the flight time is frames ÷ capture fps (`lib/cmj.ts`); a real high-fps or normal file uses its own timestamps.

## Imports and program changes

A new Excel upload creates a draft. Review its warnings in `/programs`. Scheduling for a future Monday keeps the current program active through Sunday in Brisbane. The first active-program read on or after Monday, including the scheduled job, performs the switch in a transaction. A past or current Monday starts the draft immediately. Cancel a scheduled start from the draft. Start dates with saved sessions or reviews cannot be moved through Settings.

The workbook reader restricts uploaded size to 4 MB and inflates at most 32 MiB across the parts it reads. It limits worksheets to 48, row numbers to 50,000, cells to 350,000 across the workbook and text values to 32,767 characters. Each exercise accepts up to 20 sets. A session code can have one weekly slot. A source exercise can count toward one maximum.

Upload Zepp FIT files through `/import` or `POST /api/import`. The original activity ID fixes its program and week. Reimporting an archived activity returns `unchanged`. A different activity in an occupied conditioning slot returns 409 and keeps the saved data. New workouts outside the active calendar return 400. A manual workout can be matched on the same day. Check the existing session before retrying a conflict.

## How to read the numbers

Strength estimates use the exercise's loading rule and the logged session weight when available. The fallback is the applicable bodyweight setting. The strength estimate for unilateral work uses one side, while volume includes both. For complexes, volume adds movements and strength uses the largest component rep count. Weighted pull-ups report added kg. The readiness adjustment changes the plan. Logging a skipped exercise on a red day takes an explicit override. Contact totals use completed reps and the actual exercise after a swap.

## Review and privacy

The Sunday job calls `GET /api/cron/weekly-review` at 20:00 Brisbane with `CRON_SECRET`. The Review page and `WEEKLY_REVIEW_ENABLED=false` can disable automatic sends. The schedule excludes free-text exercise and session notes and prior recommendations. The workbook context, exercise names, recorded protocols, training history, readiness, heart-rate summaries, bodyweight, CMJ and loads can be sent to Groq. Avoid personal identifiers in those fields.

For manual reviews select a started week, choose whether to share notes and earlier recommendations, and preview the exact summary. If the data changes before confirmation, preview it again. There is one 45-second provider budget including fallback and retry. Only a complete eight-section response replaces the current report. Automatic runs preserve manual reviews. Saved input and earlier versions can contain personal information. Restrict database and app access.

## Database upgrade and recovery

Use the dedicated `SC_DATABASE_URL` for this app. For an existing database through 0005, take a backup and apply `db/migrations/0006_review_history.sql` once. For a new database run all numbered SQL files in order. SQL migrations are authoritative. The history tables and triggers are queried directly by SQL. The app still runs during deployment on schema 0005, with approximate historical settings and without version history or the in-app schedule switch.

```bash
pg_dump --format=custom --no-owner --no-acl --file=sc-before-0006.dump "$SC_DATABASE_URL"
psql "$SC_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/0006_review_history.sql
```

The first snapshot is taken at installation. Older weeks use the earliest known settings, labelled approximate. Each Settings save records bodyweight, max HR, manual maxima and reset dates together. Later corrections to logged sets can still affect a regenerated summary. Open the prior version for the original input.

The Progression sheet is for reference. To recover logs and reviews, restore the dump into an **empty, isolated database**, for example with `pg_restore --exit-on-error --no-owner --no-acl --dbname="$RESTORE_URL" sc-before-0006.dump`. Compare per-program sessions, sets, swaps, notes and reviews and check settings, one_rms and history table counts against the source at backup time. Apply any remaining migrations there, disable scheduled sends and verify representative sessions and exports before changing the application connection. Keep dumps private and outside the repository.

## Verification

Use Node 24. Checks run on push, pull request or manual dispatch. SQL tests apply the migrations to a fresh local PGlite database. Browser checks use the production build, mobile Chromium, real IndexedDB, two contexts and simulated external services. They need no production secrets.

```bash
npm ci
npm run typecheck
npm test
SC_DATABASE_URL=postgresql://test:test@ep-memory.test.invalid/test npm run build
npm ci --prefix scripts/browser
scripts/browser/node_modules/.bin/playwright install --with-deps --only-shell chromium
node --test scripts/browser/training.test.cjs
```

## Environment variables

| Name | What |
|---|---|
| `SC_DATABASE_URL` | Neon connection string (`sc-program`). The older `DATABASE_URL` in the Vercel project is ControlGastos' database and is not used |
| `WEEKLY_REVIEW_ENABLED` | Set to `false` to disable all automatic sends |
| `GROQ_API_KEY` | Groq key for the weekly review |
| `GROQ_REVIEW_MODEL` | Optional: model tried first |
| `APP_PASSCODE` | Passcode for the login screen (if unset, the app is open) |
| `CRON_SECRET` | Random string (≥16 chars) Vercel sends to the scheduled route |
| `IMPORT_TOKEN` | Bearer token for `POST /api/import` (iOS Shortcut) |

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in the values
npm run dev
```

Apply the migrations to your local database before running the app.
