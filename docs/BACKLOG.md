# FAT2FIT backlog

What is done, what is not, and what could not be checked. Updated at the end of each stage.

## Stage 1: fix what exists (put live 28 December 2026)

It went live without a test copy first, at the owner's request. The test copy is still to be switched on.

Done:

- [x] Delete sessions, sets and weigh-ins, with a confirm that says what will go. Remove a set you added.
- [x] Logging with no signal: held on the phone, marked as waiting, sent by itself, no duplicates.
- [x] The app opens with no signal, from a copy of the plan and the last 90 days.
- [x] Rest timer: starts when you tick a set. 2:00 for main lifts, 1:30 for the rest. −15/+15, stop, change the lengths, silence it, or turn it off in Settings.
- [x] A note on each set. It shows again the next time you do that exercise.
- [x] Check-in results: body scan, row, swim test, blood pressure. A high reading says see your GP.
- [x] Edit the goal and check-ins. Move a planned session to another day. Correct the date of a logged one.
- [x] History by week, with every exercise.
- [x] Progress: goal-weight line, top weight, reps and estimated one-rep max.
- [x] Today: calories and protein targets at the top. Messages have their own strip, so they never cover a button.
- [x] Export and import cover the new data. A reminder appears if you haven't exported for two weeks.
- [x] Test copies are marked TEST COPY and use their own database.

How some of it works, so it isn't a surprise:

- A "main lift" is a weights exercise with a rep range that tops out at 10 or fewer.
- The timer only starts for today's sessions, not when you log an earlier day.
- The estimated one-rep max uses the Epley formula, from sets of 12 reps or fewer. For pull-ups and dips it counts your own weight, then takes it off again.
- If you haven't set a goal weight, the line uses the one in the plan's goal text. For a range it uses the higher number.
- Blood pressure limits are for readings at home: 135/85 or more is high, 180/120 or more is very high.
- If the same entry is changed on two devices, the last one sent wins.

Could not be checked from here:

- **On a real iPhone:** losing and regaining signal in the home-screen app, whether the timer's beep is heard with the silent switch on, and how the date pickers look. All of it was tested in a desktop browser at iPhone size.
- **On Supabase itself:** the owner ran the stage 1 file on the real project and reported that it worked. It was tested here on a normal Postgres database.
- **On Vercel:** the TEST COPY strip was tested by imitating a Vercel preview, not on a real one.
- **Blood pressure limits:** the NHS website can't be opened from here, so this was checked from a search summary of it. That gives 135/85 for home readings, the same as the app. The 180/120 limit comes from other NHS pages and NICE. Compare the app's wording with <https://www.nhs.uk/conditions/high-blood-pressure/>.

Known, and safe to leave for now:

- `npm audit` lists 4 moderate notices about `glob` and `minimatch`. They're tools used while building the app, not part of what runs on the phone. The only fix offered today is a step back to an older version of the build plugin. Look again at the next stage.

Left for a later stage on purpose:

- The coach doesn't know about set notes, check-in results or moved sessions yet (stage 2).
- Charts of muscle and body fat over time (stage 3). Results are listed for now.
- Calories and protein *eaten* (stage 2). Today shows targets only.

## Stage 2: coach and food (not started)

- [ ] Test the coach against the real Claude API and fix what breaks.
- [ ] Mic button where iPhone web apps support it. Optional read-aloud.
- [ ] Food tab: search, barcode, photo estimate, usual meals, quick add, totals against targets.
- [ ] The coach can log food and weigh-ins, and answer questions from your history.
- [ ] MyFitnessPal import. Needs a real export file first. Exporting appears to need their paid plan, so don't pay for it just for this.

## Stage 3: body and sharing (not started)

- [ ] InBody upload with a check before saving. Charts over time.
- [ ] Private progress photos.
- [ ] Share card.

## Stage 4: Garmin and coaching (not started)

- [ ] Garmin Connect Personal API. Known risk: since early December 2026, developers have reported Garmin refusing requests from many cloud servers. Check that first.
- [ ] One dashboard.
- [ ] Sunday check-in.

## Not in this version

Friends feed, other users, sending workouts to the watch.
