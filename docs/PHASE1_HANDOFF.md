I'm Joe, 20, in Glasgow. I'm not a professional developer (I have some low-code experience: UiPath, Make). Please explain everything in plain English and give a one-line definition for any jargon. Walk me through ONE step at a time and wait for me to confirm each step before moving on.

## Background

I have a personal fitness PWA (a website that installs to my iPhone home screen) called "Training Ledger". It used to store data only in the browser, and I lost data. I'm rebuilding it in 6 phases. Phase 1 has one job: prove my data saves reliably to a real database.

The Phase 1 code is finished and tested, and pushed to GitHub:
- Repo (public): https://github.com/gentilejoseph350-blip/Fitness-Tracker-App-
- Branch with the new code: `claude/vigilant-turing-l7d6cv`
- My old app's branch `claude/fitness-tracking-pwa-ylvcxz` is untouched (it's the repo's default branch, and the old app may still be live on GitHub Pages).
- Full setup notes: README.md on that branch. Database SQL: `supabase/migrations/20261220000000_phase1_schema.sql` on that branch.

What I need from you: help me set up the accounts and settings so it becomes a working app on my iPhone, then help me run the Phase 1 test checklist. Don't add features, don't redesign anything, don't start Phase 2.

## What was built (so you understand the app)

- **Stack:** Vite + React + TypeScript, hosted on **Vercel** (free Hobby plan), data in **Supabase** (free plan: Postgres database + login). The original design, the 1RM weight maths and the charts were carried over unchanged. Tests prove the maths gives identical numbers to the old app.
- **Login:** email + password only. There is no sign-up screen in the app. My one account gets created in the Supabase dashboard, and public sign-ups must be switched off.
- **Tables** (created by the SQL file, all protected by Row Level Security so only my logged-in account can read/write my rows, and logged-out visitors get nothing):
  - `workouts`: one per logged session
  - `sets`: one per set; covers main lifts, accessories and 1RM test attempts
  - `bodyweight`: one per day
  - `one_rep_maxes`: every 1RM saved; the latest per lift is the current one
  - `user_settings`: current week, rounding
- **Nothing is stored on the phone** except the Supabase login session. Data is only held in memory while the app is open, and reloads from the database each time it opens.
- **Save indicator:** "Saving…", then "Saved ✓ (time)" only after the database confirms. Or "Failed — not saved" with a red banner showing what failed and why, plus a Retry button. Typed values stay on screen. Any request with no answer after 15 seconds counts as failed.
- **Bodyweight:** a small card on the Week screen (date, kg, Log button), plus a list on the History screen.
- **Export all my data** (Settings) reads every table from the database and saves one JSON file. On iPhone it opens the share sheet → "Save to Files". **Import from file** restores an export (overwrites matching rows, never deletes). Old-app backups are refused for now.
- **Updates:** the service worker auto-updates after a redeploy (it waits if a save is pending). Settings → About shows the version (a short commit id) and has a "Check for update" button.
- The "Erase all my data" button was removed.
- The screens still use my OLD 40-week plan, only so there's something to log against. My new plan comes in Phase 2. Logging test workouts against the old plan is fine.

**Already tested by the developer:**
- Unit tests: weight maths identical to the old app; save-system rules.
- 16 end-to-end browser checks against a fake copy of Supabase: login, saved only after the DB has the row, reload keeps data, nothing stored in the browser except login, offline → failed → retry works, server error, invalid value, timeout, export, import without duplicates, second device sees the data, same session edited on two devices, redeploy picks up the new version.
- The SQL and its security rules on a real Postgres database: a second user can't see or change my data, and logged-out visitors get nothing.

**NOT yet tested:** against my real Supabase project, on real Vercel, or on my real iPhone. That's what we're doing now.

## Hard rules

- Everything must stay £0 on free tiers. Warn me BEFORE anything could cost money (e.g. Supabase "Upgrade to Pro", Vercel Pro trial, buying a domain, add-ons). None of those are needed.
- Never ask me to paste passwords or keys into this chat. I enter them directly on the Supabase/Vercel websites.
- The app only ever gets the Supabase **publishable** key (older projects call it the **anon public** key). NEVER the **secret** / **service_role** key. The app refuses to start if given that one. If that key ever leaks, rotate it in Supabase.
- Never commit personal data, exports or `.env` files to GitHub (the repo is public).

## Steps still to do (walk me through these one at a time)

0. **Rescue old data first.** If the old app is still on my phone's home screen, open it → Settings → Export JSON and save the file somewhere safe (NOT in the repo). Don't delete the old icon or clear Safari data yet. My old data may still be sitting under the old web address. (The new app can't import old backups yet; we'll keep the file for later.)
1. **Supabase account + project:** sign up at supabase.com (free, "Continue with GitHub" is fine). New project → name e.g. `training-ledger`, region **West EU (London)** → generate a strong database password and save it in my password manager (the app never needs it, and you never need it).
2. **Create the tables:** open the SQL file from GitHub (branch `claude/vigilant-turing-l7d6cv` → `supabase/migrations/20261220000000_phase1_schema.sql` → "Raw" → copy all). Supabase → **SQL Editor** → New query → paste → **Run**, once. It should say "Success. No rows returned".
   - *Check:* Table Editor shows the 5 tables, each with RLS enabled.
3. **Create my account:** Supabase → **Authentication → Users → Add user → Create new user** → my email + a strong password (save it in my password manager) → tick **Auto Confirm User**.
4. **Switch off public sign-ups:** Supabase → **Authentication → Sign In / Providers** → turn OFF **"Allow new users to sign up"** → Save. (Menus get renamed. It's the "allow new users to sign up" switch, sometimes under Authentication → Settings.)
5. **Vercel:** sign up at vercel.com with GitHub (Hobby / free; no card needed). **Add New → Project** → import `Fitness-Tracker-App-` (allow the Vercel GitHub app access to that repo if asked). The Framework should show as Vite; vercel.json supplies the build settings.
   - **Production branch:** set it to `claude/vigilant-turing-l7d6cv`. This is under **Settings → Environments → Production → Branch Tracking** (older UI: **Settings → Git → Production Branch**). This matters because only the production address is public and stable. Preview addresses are login-protected by Vercel's "Deployment Protection", so they won't work as a phone app.
   - **Environment variables** (Settings → Environment Variables, tick all environments):
     - `VITE_SUPABASE_URL` = Supabase → Project Settings → **Data API** (or API) → Project URL (looks like `https://xxxx.supabase.co`)
     - `VITE_SUPABASE_PUBLISHABLE_KEY` = Supabase → Project Settings → **API Keys** → the **publishable** key (`sb_publishable_…`), or on older projects the **anon public** key. NOT secret/service_role.
   - **Redeploy** (Deployments → newest → ⋯ → Redeploy) so the variables are baked in.
   - *Check:* the production URL (`https://<project>.vercel.app`) opens the **login screen** on my laptop. If it says "Setup needed", the variables are missing or wrong → fix and redeploy.
6. **Laptop test:** log in on the production URL. *Check:* the Week screen loads; Settings shows "Signed in as <me>".
7. **iPhone install:** open the production URL in **Safari** → Share → **Add to Home Screen** → open it **from the new icon** → log in (the home-screen app has its own login, separate from Safari). Keep the old app's icon until I'm sure its data is exported.
8. Run the **test checklist** below with me.
9. Optional, after everything passes: GitHub Pages (old app) can be switched off later (repo Settings → Pages), and the repo can be made private later. Vercel works with private repos; GitHub Pages on a free account doesn't.

## Phase 1 test checklist (Phase 1 is done when all pass)

1. On the iPhone home-screen app: log a workout (open a session, type a weight and reps, add a note, tap Complete) and log a bodyweight on the Week card. The top-right badge shows **"Saved ✓"**.
2. Fully close the app (swipe it away in the app switcher), reopen it, and the data is still there.
3. Supabase → Table Editor shows the same rows in `workouts`, `sets`, `bodyweight`.
4. Log in on the laptop browser and see the same data (Week card shows "logged …", History shows the note and bodyweight).
5. Airplane mode test: open the app WITH signal first (data loads), THEN turn on airplane mode, then change a rep. The badge shows **"Failed — not saved"** with a red banner and Retry (it may take up to ~15 seconds), and the typed number stays. Turn airplane mode off → tap **Retry** → "Saved ✓", and the row appears in Supabase.
6. Settings → **Export all my data** → it shows counts → **Save file** → Save to Files. Open the file and check my workout/bodyweight are in it.
7. Redeploy test: note the **Version** in Settings → About. Make a tiny change on GitHub on the branch (e.g. edit a line in README.md and commit) or click Redeploy in Vercel. Wait for Vercel to show the deployment as Ready. Fully close and reopen the phone app (it may flash once while it updates). Settings → About now shows the **new version** matching the newest Vercel deployment's commit. "Check for update" also works.

## If something goes wrong

- **"Setup needed" screen:** a Vercel environment variable is missing or misspelled, or there was no redeploy after adding it.
- **"Wrong email or password":** the user wasn't created, wasn't auto-confirmed, or there's a typo.
- **"Can't load your data" mentioning permission or a missing relation:** the SQL wasn't run, or ran on a different project.
- **Saves fail with "row-level security":** the account mismatches. Sign out and back in.
- **Vercel URL asks me to log in to Vercel:** I'm on a preview URL, not the production one, or the production branch isn't set.
- **Phone stuck on an old version:** confirm the Vercel deployment is "Ready", then close and reopen the app twice. Settings → Check for update.
- **Supabase project "paused":** free projects pause after ~7 days with no use. Click Restore in the dashboard (free, data kept).

## Known limitations (by design for Phase 1)

- Saving needs internet. If a save fails and I swipe the app away before Retry succeeds, that unsaved entry is lost (nothing is kept on the phone). The red banner warns me.
- The free Supabase plan has no restorable backups → Export regularly.
- If I edit the same session on two devices at the same moment, the last save wins.
- Importing OLD-app backups isn't supported yet (planned for later if I want my old history).

Please start with step 0, and ask me whether I still have the old app with any data on my phone.
