# FAT2FIT

A personal training hub that installs to the iPhone home screen (a PWA): a dashboard with a daily
call on whether to train or rest, today's session and quick logging, where you started and where
you're heading, a food diary, an editable training plan, pictures to share, and an optional
built-in coach (Claude). Five tabs: **Insights, Progress, Coach, Plan, Food.**
All data lives in a Supabase database. The phone keeps only the login, entries that haven't
been sent yet, and a copy of recent data so the app opens with no signal.

What's done, what isn't and what couldn't be checked: [docs/BACKLOG.md](docs/BACKLOG.md).

**The training plan is private and is not in this repo.** It's a file you load once in the
app, which keeps it in your own database.

## How it works

| Piece | What it is |
|---|---|
| **Supabase** (free tier) | Postgres database + login. The home of all your data. |
| **Vercel** (free Hobby tier) | Builds and hosts the app at a fixed `https://….vercel.app` address. |
| **App** | Vite + React + TypeScript. |
| **Coach** (optional, **costs money**) | `api/chat.js`, a small server function on Vercel that talks to the Claude API. Off until you add a key. `api/read.js` reads photos and files the same way: food, labels, body scans, check-in results, and lists or notes. |
| **Garmin** (optional, free) | `api/garmin.js` fetches your watch's figures through Garmin's official Personal API. Off until you add a key. |
| **Food search** (free) | A UK food list built into the app, then [Open Food Facts](https://world.openfoodfacts.org) for shop-bought food, only when you ask it to. |

- **The plan** is one document plus a list of dated changes. A swap "from Monday on" adds a
  change that starts on Monday. The original is never edited, and any change can be undone.
- **Past sessions can't change.** Each session keeps its own copy of what was planned that day.
- **The week** runs Monday to Sunday. Saved plans keep their numbers for two weeks, because the
  first ones were written that way, and `src/lib/plan.ts` turns them into a week. Every screen says
  where you are in the plan the same way, "Week 1 of 22", from one function there (`programme`).
- **Day one:** Settings → *Start fresh* erases what you choose from before a date, and loads a plan
  that starts on it. From then on nothing older counts towards totals, averages, charts or targets,
  even if you kept it or Garmin sends it again. It's all still in History.
- **A new plan** can come from a file made for this app, an export, or your own PDF, Word file,
  spreadsheet or photo. The first two are read on the phone. The others are copied out by Claude, so
  they need the coach turned on. You see the plan before it replaces yours, and what your document
  doesn't say is never made up.
- **Today's session** comes from what's left of this week, and never puts legs the day after a
  hard class. It's plain rules (`src/lib/training.ts`), not AI.
- **The coach's call, insights, suggestions, weekly wins, meal ideas and food analysis** are plain
  rules too. They compare your figures with your own usual, cost nothing, and say so when there's
  too little to go on. There's no made-up score.
- **Colours:** blue is training, orange is food, violet is recovery and teal is your body, on every
  screen. They're in one place at the top of `src/styles.css`, and nothing is said by colour alone.
- **The muscle map** is an estimate from the names of the exercises you logged
  (`src/lib/exercises.ts`). The body figures and the how-to drawings are made by the app itself.
- **Weights** start blank. After that the app shows last time's numbers, and adds weight once
  every set reached the top of the rep range.
- **The old 40-week programme's** sessions are kept, read-only, under History.

- **Login:** email + password only. There is no sign-up form. The single account is created
  in the Supabase dashboard and public sign-ups are switched off.
- **Security:** Row Level Security (RLS) on every table, so only the logged-in owner can read or
  write their rows. Not-logged-in visitors get no access at all. Tested in
  `supabase/tests/rls_test.sql`.
- **Save indicator:** "Saving…" → "Saved ✓ (time)" only after the database confirms the
  write. If the database refuses, "Failed — not saved" with a red banner, the reason, and a
  **Retry** button. What you typed stays on screen. Nothing is silently dropped.
- **No signal:** "No signal. 3 entries waiting", and a dashed tick on each set that hasn't gone
  up. Entries are held on the phone and sent by themselves when there's signal, in order.
  Each has its own ID, so sending one twice can't make a duplicate. They survive closing the
  app, but not deleting it from the home screen. Any request that hasn't answered after 15
  seconds counts as no signal.
- **What's kept on the phone:** unsent entries, and a read-only copy of the plan and the last 90
  days (`src/data/phone.ts`). Signing out wipes both, and warns first if anything is unsent.
- **Deleting** a session, set, weigh-in or check-in result asks first and says what will go.
  It's permanent. Afterwards it exists only in exports you made earlier.
- **Two devices:** if you change the same thing on both, the last one sent wins.
- **Updates:** after a redeploy the installed app switches to the new version by itself the
  next time it opens or comes back to the screen. It waits while a save is on its way, a form
  is open or the rest timer is running. **Settings → This app** shows the version (the commit id). Compare it
  with the newest deployment in Vercel.
- **Progress photos** are files in a private Supabase Storage folder, plus a row each in
  `progress_photos`. Only the owner's login can open them, there are no public links, and they
  are never kept on the phone. Deleting removes the file first, then the row.
- **Share pictures** are drawn on the phone (`src/lib/poster.ts`) and handed to its share sheet.
  Nothing is uploaded. What may go on one is decided in one place, `src/data/share.ts`: weight and
  health figures only if you turn them on for that picture, and never notes, places or Garmin's
  activity names.
- **Export / Import:** Settings → *Export my data* reads every table from the database
  and saves one JSON file, or a .zip with the photos beside it if there are any. *Import a
  file* restores either (adds or overwrites rows, never deletes). Backups from the old
  pre-database app are refused with a message.
- **Free-tier notes:** Supabase pauses a free project after ~7 days with no use. Data is
  kept, and you click "Restore" in the dashboard. The free plan has no restorable backups, so
  export now and then.

## Setup (one time)

1. **Supabase:** create a free project (region: West EU / London). Keep the database password
   in a password manager. The app never needs it.
2. **Tables:** Supabase → SQL Editor → paste all of
   `supabase/migrations/20261220000000_phase1_schema.sql` → Run. Then do the same with
   `20261227000000_fat2fit.sql`, `20261228000000_stage1.sql` and `20261229000000_stage2.sql`
   from the same folder. The app's Insights screen also offers whichever of the last three are
   missing, to copy in one go. Those three are safe to run again.
3. **Your account:** Authentication → Users → Add user → Create new user (tick *Auto Confirm User*).
4. **Switch off sign-ups:** Authentication → Sign In / Providers → turn **off** "Allow new
   users to sign up" → Save. (Menu names change sometimes. It's the "allow new users to sign
   up" switch.)
5. **Vercel:** sign up with GitHub (Hobby), *Add New → Project*, import this repo. Framework:
   Vite (auto). Settings → Git → **Production Branch** = the branch with this code. Settings →
   Environment Variables, add both, ticking **Production only** (see "The test copy" below):
   - `VITE_SUPABASE_URL`: Supabase → Project Settings → Data API / API → Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: Supabase → Project Settings → API Keys → the
     **publishable** key (older projects: the **anon public** key). **Never** the secret /
     `service_role` key. The app refuses to start if given that one.

   Then redeploy (Deployments → ⋯ → Redeploy).
6. **iPhone:** open the production URL in Safari → Share → *Add to Home Screen* → open it from
   the icon → sign in. (The home-screen app keeps its own login, separate from Safari.)
7. **Plan:** upload your plan on the Insights or Plan screen.

## The test copy

Vercel builds every other branch as a **Preview**: a separate copy of the app to try before it
goes live. It must never touch your real data, so it gets its own database:

1. Supabase: create a second free project, for example `fat2fit-test` (the free plan allows
   two). Run the four SQL files in it, in order. Add a user with a **different password**, and
   turn sign-ups off there too.
2. Vercel → Settings → Environment Variables: edit the two existing `VITE_SUPABASE_…`
   variables so only **Production** is ticked. Then add both names again with the **test**
   project's values and only **Preview** ticked.
3. Previews show a red **TEST COPY** strip with the name of the database they use. If it
   isn't the test project's, stop and fix step 2.

A branch listed under `git.deploymentEnabled` as `false` in `vercel.json` isn't built at all.
That's on for a new branch until steps 1 and 2 are done.

## Turning on the coach (optional, costs money)

The Claude API is billed separately from a Claude subscription. In the Claude Console, buy a
small amount of credit and leave auto-reload off, so it can never spend more than you put in.

In Vercel → Settings → Environment Variables, then redeploy:

| Name | What |
|---|---|
| `ANTHROPIC_API_KEY` | The key. **Server only. Never add `VITE_` in front:** anything starting with `VITE_` is built into the public app. |
| `CHAT_MODEL` | Optional. Which Claude model answers. The default is the cheapest current one. Prices are in `server/config.js`. |
| `CHAT_DAILY_LIMIT_USD` | Optional. The most one day can cost. Default `0.25`. |

- Only the account that owns the training data can use it. The server checks the login with
  Supabase on every message.
- Before each message the server sets aside the most it could cost, in the database. If that
  would go over the day's limit, Claude isn't called.
- The coach can only *propose*. It shows a card, and nothing is saved until you confirm it.
- Your message, plan, sessions, every exercise you've logged, food, weigh-ins, check-in results,
  the last 7 days from your watch and "About you" notes go to Anthropic with each message. If it
  needs older detail it asks the app for it, and only what it asked for goes.
- A photo or file goes only when you add one, and isn't kept. Progress photos go only when you
  ask for a comment on two of them. Your email doesn't go.

## Connecting Garmin (optional, free)

1. On a laptop, sign in to Garmin Connect and open its
   [Personal API page](https://connect.garmin.com/app/settings/personalApiToken). Create a key and
   pick 1 year. Garmin shows it once, so copy it straight away.
2. In Vercel → Settings → Environment Variables, add `GARMIN_API_KEY` with the key as its value.
   **Server only. Never add `VITE_` in front.** Then redeploy.
3. In the app: Settings → Garmin → *Check again*, then *Fetch my last 30 days*.

- The key stays on the server. The app never asks for your Garmin password, and it only reads.
- Where you were, and anything about your Garmin account, is left out. Only the figures the app
  shows are saved.
- If it says Garmin turned our server away, the key is probably fine. See
  [docs/BACKLOG.md](docs/BACKLOG.md), Part 3.

## Developing

```bash
npm install
cp .env.example .env.local   # then fill in the two values; .env.local is never committed
npm run dev                  # local dev server
npm test                     # unit tests: plan, suggestions, weights, coach rules, saving
npm run e2e                  # end-to-end in Chromium against a fake Supabase, Claude and Garmin (needs Playwright installed)
npm run build                # production build into dist/
```

Database checks on a plain local Postgres (no Supabase needed):

```bash
psql -d <scratch-db> -f supabase/tests/local_auth_stub.sql \
  -f supabase/migrations/20261220000000_phase1_schema.sql -f supabase/tests/rls_test.sql \
  -f supabase/migrations/20261227000000_fat2fit.sql -f supabase/tests/fat2fit_test.sql \
  -f supabase/migrations/20261228000000_stage1.sql -f supabase/tests/stage1_test.sql \
  -f supabase/migrations/20261229000000_stage2.sql -f supabase/tests/stage2_test.sql
```

## Layout

```
index.html                 app shell (Vite entry)
src/main.tsx, App.tsx      start-up, login gate, screens + tab bar
src/views/                 Insights, Progress (its sections are in Areas, one week or month in LookBack), Coach, Plan, Food, Session, Done (just finished), Eating (how you're eating), Changes, Review (weekly check-in), Lifts, Muscles, Body, Photos, History, Garmin, Share, Settings, Fresh (start again), Login
src/components/            shared pieces: chart, muscle map, body figure, swaps, how-tos, mic, file boxes, food, check-in and plan forms, scanner, rest timer, save status
src/components/Widgets.tsx, WidgetGrid.tsx   the look every screen shares, and dragging widgets about
src/components/PlanUpload.tsx   a new plan from any file, and the look at it before it's used
src/data/store.ts          the app's data while it's open, and what each change does
src/data/tables.ts         what each food, photo and Garmin row looks like, both ways
src/data/db.ts             the few database calls it uses
src/data/phone.ts          what's kept on the phone: unsent entries + a copy for no signal
src/data/saveQueue.ts      saving / waiting / saved / failed + retry
src/data/files.ts          the private photo folder: send, fetch, list, delete
src/data/photos.ts         progress photos: the file and its row kept in step
src/data/exportImport.ts   export all data / import an export
src/data/figures.ts        what a week, a month or the plan adds up to. The dashboard, check-in and coach all use it
src/data/review.ts         the weekly check-in: gathers the facts, and does what you choose
src/data/share.ts          what a share picture may say about a session, a best, a week or a month
src/data/week.ts           one week a day at a time: what you did or what's planned. Insights and Plan both draw it
src/data/call.ts, insight.ts, suggest.ts, wins.ts, goal.ts, mealIdeas.ts, eating.ts   gather the facts for the rules in src/lib/
src/data/simpleMeals.ts    plain meals to suggest, made from the UK food list
src/data/garmin.ts         fetching from Garmin, and which session each activity belongs to
src/data/home.ts           the widgets on Insights, their order and which are shown
src/data/coachApi.ts       talks to /api/chat
src/data/ukFoods.json      the built-in UK food list
src/coach/actions.ts       every card the coach can show: what it says, what it does, how it's undone
src/coach/context.ts       what the coach is told about you
src/coach/lookup.ts        what it can ask to see on top of that
src/coach/voice.ts         the mic and reading replies out
src/lib/plan.ts            the plan as data: dated changes, undo, weeks
src/lib/planBuild.ts       turns "4 weeks, 3 sessions" into a full plan with dates
src/lib/planRead.ts        turns a plan copied out of your own document into one the app can use
src/lib/training.ts        today's suggestion, next weights, shorter sessions, weekly average
src/lib/review.ts          the rules behind the weekly suggestion and the rough-night nudge
src/lib/call.ts            the rules behind train, go easy or rest
src/lib/insight.ts         the rules behind the insights about your day and week
src/lib/goal.ts, trend.ts  start, now and goal, and which way each figure has moved since day one
src/lib/suggest.ts, mealIdeas.ts, eating.ts, calories.ts   the rules behind suggestions, meal ideas and the food analysis
src/lib/exercises.ts       the exercises it knows: muscles, kit and likely swaps
src/lib/figure.ts, howto.ts   the body the muscle map is drawn on, and the how-to drawings and tips
src/lib/spoken.ts          numbers and sets out of what you said
src/lib/files.ts           opens CSV, Excel and Word files on the phone
src/lib/watch.ts           what each Garmin activity is called, and which session it fits
src/lib/checkins.ts        check-in results, and what a blood pressure reading means
src/lib/bodyscan.ts        reads InBody files, and spots figures that don't agree
src/lib/charts.ts          the sums behind the charts: round numbers, dates, nearest day
src/lib/food.ts            amounts, units and totals
src/lib/poster.ts          draws the share pictures
src/lib/rest.ts            the rest timer
src/lib/supabase.ts        the database connection (env vars, 15 s timeout)
src/pwa.ts                 service worker registration + safe auto-update
api/                       chat.js (the coach), read.js (reading photos) and garmin.js. Plain JavaScript, never in the browser
server/                    what those three do, files.js (checks what's sent), and login.js, which checks it's you
server/tools.js            what the coach is allowed to propose, and its instructions
server/config.js           which model, the prices and the daily limit
public/                    icons, font, manifest
supabase/migrations/       SQL that creates the tables + security rules
supabase/tests/            database tests (+ stub for running them on plain Postgres)
tests/                     unit + end-to-end tests, with a made-up example plan
vercel.json                build settings, server time limit, no-cache headers
data/, js/programme.js, scripts/   OLD 40-week plan + its generator (left untouched)
```

## Never commit

`.env*` files (except `.env.example`), plan files, export/backup files (.json or .zip), photos, the Claude or Garmin key, or any Supabase secret key.
`.gitignore` blocks the common names. The repo is public.
