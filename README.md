# S&C Program

Mobile-first web app to run an 8-week strength & conditioning program for wrestling and grappling (Charles Allan Price's method): what's on today, set-by-set logging with RPE and the daily traffic light, Charles' YouTube videos for every exercise, progress charts, and a weekly review written by a Groq-powered coach agent.

> This repo used to hold ControlGastos. The last version of that app is commit `35c7182`.

## Stack

- Next.js 15 (App Router, server actions) + React 19 + Tailwind 4
- Neon Postgres (project `sc-program`, Sydney) via Drizzle ORM (`neon-http`)
- Groq (`openai/gpt-oss-120b`, falling back to `llama-3.3-70b-versatile`) for the weekly review
- Vercel (region `syd1`), weekly schedule in `vercel.json`

## How it works

| Page | What it does |
|---|---|
| `/` Today | Week N of 8, today's session from the template (Mon A, Wed B, Fri C, Sat conditioning, Tue/Thu mat), catch-up for missed days |
| `/session/[week]/[day]` | Logger: traffic light + CMJ + bodyweight, sets (kg / reps / RPE / ✓), target loads from % × 1RM, last time + progression hint, rest timer, notes, ⇄ swap, session RPE |
| `/conditioning/[week]` | The week's energy-system session (main / alternative / optional) and its log |
| `/mat` | Quick mat-session log (type, minutes, RPE), with the heart-rate panel for imported workouts |
| `/import` | Upload a Zepp `.fit` export (mat or conditioning) |
| `/program`, `/guide` | 8-week overview and the program rules, mesocycles, standards, protocols |
| `/progress` | 1RMs and Charles' standards, e1RM per lift, weekly load (RPE × min), jump contacts vs plan, CMJ and bodyweight |
| `/review` | Weekly reviews + "Run review now" |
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

**Zepp / Amazfit import**: in Zepp a workout can be exported as a `.fit` file. `lib/fit-import.ts` reads it with Garmin's FIT SDK and turns it into one standard record: start, duration, avg/max/min HR, calories, training effect, Zepp load, seconds in HR zones (% of the max HR in Settings), Edwards TRIMP and a 10-second HR series. `lib/workout-import.ts` stores it as a mat session (merging into the hand-logged one of that day if there is exactly one) or as the week's conditioning. Two ways in: the `/import` page, or `POST /api/import` with `Authorization: Bearer $IMPORT_TOKEN` and the raw file as body (options as headers `x-type`, `x-rpe`, `x-target`, `x-notes`) — that's what the iOS Shortcut "Import to S&C" uses from the share sheet. `x-type` takes a mat type (No-Gi, Gi…) or `Conditioning` / `Conditioning alt` / `Conditioning optional`, so the Shortcut picks everything from one list. Conditioning goes to the week of the workout's date, keeps the protocol logged by hand (or uses the week's main / alternative / optional from the plan). Sessions imported without RPE show a one-tap RPE card on Today.

**Weekly review**: every Sunday 20:00 Brisbane the `weekly-review` schedule calls `GET /api/cron/weekly-review` (protected by `CRON_SECRET`). `lib/review.ts` builds a compact summary of the week (prescription vs logged sets, contacts, traffic lights, CMJ, conditioning, mat load, e1RM trend, next week's plan, last week's recommendations) and sends it to Groq. `lib/review-history.ts` adds week-over-week references: under each loaded exercise its previous times (same name), a like-for-like comparison with the last one (e1RM %, top set, plan/mesocycle change, whether the +2.5 kg rule was applied; pull-ups/dips include bodyweight), the athlete's exercise notes (this week and earlier ones); and a CMJ block against a baseline (mean of the first 3 readings) and last week, with the mat load of the 48 h before each reading and a fatigue flag. The review has a "Your notes" section answering each note. Only data up to the reviewed week is used. The result is stored in `weekly_reviews` and shown on `/review`.

## Environment variables

| Name | What |
|---|---|
| `SC_DATABASE_URL` | Neon connection string (`sc-program`). The older `DATABASE_URL` in the Vercel project is ControlGastos' database and is not used |
| `GROQ_API_KEY` | Groq key for the weekly review |
| `GROQ_REVIEW_MODEL` | Optional: model tried first |
| `APP_PASSCODE` | Passcode for the login screen (if unset, the app is open) |
| `CRON_SECRET` | Random string (≥16 chars) Vercel sends to the scheduled route |
| `IMPORT_TOKEN` | Bearer token for `POST /api/import` (iOS Shortcut) |

## Local development

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev
```

Schema: `db/migrations/*.sql` (already applied to Neon). `db/schema.ts` mirrors it for Drizzle.
