# Training Ledger

A personal, mobile-first PWA for running a fixed **40-week / 200-session** strength
programme (Phase 1: weeks 1–20, Phase 2: 21–30, Phase 3: 31–40). Everything lives on
your device — no login, no backend, works offline, installs to your home screen.

Built deliberately simple: plain HTML/CSS/JS, **no build step, no framework, no
dependencies at runtime**. Open it, add it to your phone, log your lifts.

![Week view · session detail · progress charts](icons/icon.svg)

## What it does

- **Week view (home)** — the current week's 5 sessions (A–E) as cards: focus, main
  lift, the **target weight** (the big number), and a done/not-done status. Complete
  them in any order.
- **Auto-calculated weights** — Phase 1 uses the fixed kg from your plan; Phase 2–3
  calculate each working weight from your **current 1RM × the session's %**, rounded to
  your chosen increment. Tap into a session to log what you *actually* lifted — that's
  saved as your log and **never changes your 1RM** unless you say so.
- **Editable 1RMs** — squat, bench, deadlift and pull-up added-load live in Settings
  behind an explicit **Save** button, so nothing changes until you commit it. Retest
  weeks (20 / 30 / 40) turn the session card into a "test & bank a new 1RM" prompt that
  re-drives every calculated weight after it.
- **Per-set logging** — each compound movement gives a weight box per prescription line
  and a **reps box for every set** (so a 4×5 is four boxes; Phase 3 splits into a top
  set + back-off), letting you record exactly how many reps you hit at each set.
- **Accessory weight estimates** — every supplementary exercise shows a suggested weight
  (anchored to your 1RMs or a sensible base, nudging up ~2.5–5 kg per week within each
  block). It's editable and saved per session, and bodyweight/plyometric moves are
  labelled instead. Tick to mark done.
- **Notes** — a free-text field per session for how it felt, RPE, anything worth
  remembering. Conditioning (session C) is a format toggle plus notes.
- **Progress counter** — a prominent **X / 200** with a per-phase breakdown
  (P1 X/100 · P2 X/50 · P3 X/50).
- **History** — every completed session, grouped by week, newest first, with weights and
  notes.
- **Progress charts** — a line chart per main lift built from your **logged actual
  weights** (not just the targets), so you see real progression.
- **Backup & share** — from Settings: **Copy progress for Claude** puts a readable
  markdown summary on your clipboard to paste into a chat for AI insights, and
  Export / Copy / Import JSON is your full device backup.

## Running / installing it

Because it's a PWA (service worker + installable), it needs to be served over
`http(s)` — opening `index.html` straight off disk works for the core app, but offline
caching and "add to home screen" need a URL.

**Quick local run:**

```bash
cd Fitness-Tracker-App-
python3 -m http.server 8000
# then open http://localhost:8000 on your machine
```

**Host it (recommended — so you can install it on your phone):** push this repo and
enable **GitHub Pages** (Settings → Pages → deploy from branch, root). Then open the
Pages URL on your phone:

- **iOS (Safari):** Share → *Add to Home Screen*.
- **Android (Chrome):** ⋮ menu → *Install app* / *Add to Home Screen*.

It then launches full-screen like a native app, and works with no signal in the gym.

## Your data — how it's kept safe

Nothing leaves your device, and persistence is deliberately layered so a single failure
can't lose your history:

- **Written immediately.** Every change (completing a session, logging a set, saving a
  1RM) is committed synchronously — ticking a session and instantly locking your phone
  is safe. Free-text notes coalesce for a moment, then flush when the app is
  backgrounded (`pagehide` / `visibilitychange`, the only events iOS reliably fires).
- **Three copies.** A primary `localStorage` key, a redundant backup key, and an
  IndexedDB mirror. Each save is stamped with a revision; on launch the app adopts
  whichever copy is furthest ahead and heals the others — so if `localStorage` is
  evicted, your log is restored from the mirror automatically.
- **Never self-destructs.** If saved data can't be read, the app suspends saving and
  tells you, rather than silently starting blank and overwriting it. Unreadable payloads
  are quarantined, not deleted.
- **Protected storage requested** via `navigator.storage.persist()` to avoid eviction.

**Settings → Data health** shows the live state: last save, backup copy, mirror,
whether protected storage was granted, and whether you've installed to the home screen.

### Two things that genuinely can lose data

1. **Install it to your home screen.** In a plain browser tab, iOS Safari clears
   script-writable storage after ~7 days without visiting the site. Installed web apps
   get protected storage and are exempt. This is the single most important step.
2. **Storage is per-origin.** `https://you.github.io/...` and a custom domain are
   *different* origins with separate data — switching between them looks like everything
   vanished. Pick one URL and stick to it. Private/incognito tabs and in-app browsers
   (opening the link from inside a chat app) also keep separate, temporary storage.

**Back up anyway:** Settings → *Export JSON* (or *Copy JSON*) and keep a copy somewhere
safe. Restore with *Import from file* or *Paste backup*.

The 1RMs ship with **placeholder starting values** (Squat 150 · Bench 120 · Deadlift 210
· Pull-up +45 kg). Phase 1 ignores them (it's fixed kg); set your real numbers in
Settings before Phase 2, or bank them at the Week 20 retest.

## The programme data

The 200 sessions are parsed from the two plan documents into a single read-only data
structure:

- **`data/programme.json`** — human-readable canonical data (phases, per-phase session
  templates A–E, and the weekly main-lift prescriptions).
- **`js/programme.js`** — the same data shipped as `window.PROGRAMME` (what the app
  loads; no fetch needed so it works from `file://` too).
- **`scripts/build-programme.py`** — regenerates both from the plan tables. Edit the
  tables in that script and run it if your programme ever changes:

  ```bash
  python3 scripts/build-programme.py
  ```

Shape (per session): `slot` (A–E), `name`/`focus`, `mainLift` (squat/bench/deadlift/
pull-up, or none for conditioning), and prescription **segments** — each a
`sets × reps` with either a fixed `kg` (Phase 1) or a `pct` of your 1RM (Phase 2–3;
Phase 3 has a top set + back-off). Deload, retest and AMRAP weeks are flagged.

## Project layout

```
index.html              app shell
css/styles.css          dark "steel & signal" theme
js/programme.js         the 200-session programme (generated)
js/storage.js           durable persistence (localStorage ×2 + IndexedDB mirror)
js/calc.js              weight engine (1RM × % → rounded kg)
js/store.js             app state, progress, export/import
js/charts.js            dependency-free SVG line charts
js/app.js               router + views + interactions
manifest.webmanifest    PWA manifest
service-worker.js       offline caching
fonts/anton-400.woff2   display face for the weight numerals (self-hosted)
icons/                  app icons
data/, scripts/         parsed programme + generator (provenance)
```

## Notes

- Weights round to the nearest **2.5 kg** by default (changeable in Settings: 2.5 / 1.25
  / 5 kg).
- No analytics, no network calls, no third-party code.
