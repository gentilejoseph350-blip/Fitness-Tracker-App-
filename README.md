# Training Ledger

A personal, mobile-first strength-training log that installs to the iPhone home screen
(a PWA). **Phase 1 (this version): every piece of data lives in a Supabase database.**
Nothing is stored on the phone except the login session.

> Status: Phase 1 of 6, "prove that data saves reliably". The screens still show the
> **old 40-week plan** (`data/programme.json`), only to have something to log against.
> The current plan is loaded in Phase 2. The database tables don't depend on the old plan.

## How it works

| Piece | What it is |
|---|---|
| **Supabase** (free tier) | Postgres database + login. The only place data lives. |
| **Vercel** (free Hobby tier) | Builds and hosts the app at a fixed `https://….vercel.app` address. |
| **App** | Vite + React + TypeScript. Design, weight maths and charts are carried over unchanged from the original app. |

- **Login:** email + password only. There is no sign-up form. The single account is created
  in the Supabase dashboard and public sign-ups are switched off.
- **Security:** Row Level Security (RLS) on every table, so only the logged-in owner can read or
  write their rows. Not-logged-in visitors get no access at all. Tested in
  `supabase/tests/rls_test.sql`.
- **Save indicator:** "Saving…" → "Saved ✓ (time)" only after the database confirms the
  write → or "Failed — not saved" with a red banner, the reason, and a **Retry** button. What
  you typed stays on screen. Nothing is silently dropped. Any request that hasn't answered
  after 15 seconds counts as failed.
- **No internet = no saving.** Data is never kept on the phone, so if a save fails and you
  swipe the app away before Retry succeeds, that unsaved entry is lost. The red banner warns you.
- **Updates:** after a redeploy the installed app switches to the new version by itself the
  next time it opens or comes back to the screen. If a save is still pending, it waits until
  that save is confirmed. **Settings → About** shows the version (the commit id). Compare it
  with the newest deployment in Vercel.
- **Export / Import:** Settings → *Export all my data* reads every table from the database
  and saves one JSON file. *Import from file* restores such a file (adds or overwrites rows,
  never deletes). Backups from the old pre-database app are refused with a message.
- **Free-tier notes:** Supabase pauses a free project after ~7 days with no use. Data is
  kept, and you click "Restore" in the dashboard. The free plan has no restorable backups, so
  export now and then.

## Setup (one time)

1. **Supabase:** create a free project (region: West EU / London). Keep the database password
   in a password manager. The app never needs it.
2. **Tables:** Supabase → SQL Editor → paste all of
   `supabase/migrations/20261220000000_phase1_schema.sql` → Run (once).
3. **Your account:** Authentication → Users → Add user → Create new user (tick *Auto Confirm User*).
4. **Switch off sign-ups:** Authentication → Sign In / Providers → turn **off** "Allow new
   users to sign up" → Save. (Menu names change sometimes. It's the "allow new users to sign
   up" switch.)
5. **Vercel:** sign up with GitHub (Hobby), *Add New → Project*, import this repo. Framework:
   Vite (auto). Settings → Git → **Production Branch** = the branch with this code. Settings →
   Environment Variables, add both, for all environments:
   - `VITE_SUPABASE_URL`: Supabase → Project Settings → Data API / API → Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: Supabase → Project Settings → API Keys → the
     **publishable** key (older projects: the **anon public** key). **Never** the secret /
     `service_role` key. The app refuses to start if given that one.

   Then redeploy (Deployments → ⋯ → Redeploy).
6. **iPhone:** open the production URL in Safari → Share → *Add to Home Screen* → open it from
   the icon → sign in. (The home-screen app keeps its own login, separate from Safari.)

## Developing

```bash
npm install
cp .env.example .env.local   # then fill in the two values; .env.local is never committed
npm run dev                  # local dev server
npm test                     # unit tests: weight maths = old app; save-system rules
npm run e2e                  # end-to-end in Chromium against a fake Supabase (needs Playwright installed)
npm run build                # production build into dist/
```

Database checks on a plain local Postgres (no Supabase needed):

```bash
psql -d <scratch-db> -f supabase/tests/local_auth_stub.sql \
  -f supabase/migrations/20261220000000_phase1_schema.sql -f supabase/tests/rls_test.sql
```

## Layout

```
index.html                 app shell (Vite entry)
src/main.tsx, App.tsx      start-up, login gate, screens + tab bar
src/views/                 Week (incl. bodyweight), Session, History, Progress, Settings, Login
src/data/store.ts          in-memory data + every database read/write
src/data/saveQueue.ts      saving / saved / failed + retry
src/data/exportImport.ts   export all data / import an export
src/lib/calc.ts            weight engine (1RM × % → rounded kg), ported 1:1
src/lib/charts.ts          SVG line charts, ported 1:1
src/lib/supabase.ts        the database connection (env vars, 15 s timeout)
src/pwa.ts                 service worker registration + safe auto-update
src/styles.css             original design (unchanged); src/phase1.css = additions
public/                    icons, font, manifest
supabase/migrations/       SQL that creates the tables + security rules
supabase/tests/            RLS test (+ stub for running it on plain Postgres)
tests/                     unit + end-to-end tests
vercel.json                build settings + no-cache headers for sw.js / index.html
data/, js/programme.js, scripts/   OLD 40-week plan + its generator (left untouched)
```

## Never commit

`.env*` files (except `.env.example`), export/backup JSON files, or any Supabase secret key.
`.gitignore` blocks the common names. The repo is public.
