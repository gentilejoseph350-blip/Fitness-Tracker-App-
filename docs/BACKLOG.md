# FAT2FIT backlog

What is done, what is not, and what could not be checked. Updated at the end of each stage.

The newest part is [Round 3](#round-3-one-look-insights-and-a-fresh-start-live-30-december-2026), near the end. It
renamed the Today screen to **Insights** and rebuilt Progress, so where an older part below says
"Today", that's the screen now called Insights.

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

- The repo is public. Making it private would hide it, but Vercel's free plan then only builds commits made by the Vercel account's owner, so updates pushed by Claude would stop going live. Sort that out first.
- `npm audit` lists 4 moderate notices about `glob` and `minimatch`. They're tools used while building the app, not part of what runs on the phone. The only fix offered today is a step back to an older version of the build plugin. Look again at the next stage.

## Stage 2: the rest of the app (all four parts live 28 December 2026)

Built in four parts, each put live once it was tested: coach and food, body and photos, Garmin
and dashboards, sharing and polish. All four use one database file,
`supabase/migrations/20261229000000_stage2.sql`. Until that's been run, the app keeps working
as before and the Insights screen shows what to do.

### Fixed after going live

- [x] The coach said "Your login has expired" to a good login. The server sent the login to Supabase twice in one header, and Supabase refuses that. Photo reading and Garmin had the same fault. The tests missed it because their pretend Supabase accepted the doubled header. It's now as strict as the real one.
- [x] When a login check fails, the message says what really went wrong, and Vercel's log has Supabase's own status and code (search for "Supabase login check failed"). Never the login or a key.
- Still to confirm on the live app: the coach's first real reply.

### Part 1: coach and food

Done:

- [x] **Food tab.** Search a UK food list that's built in (works with no signal), then Open Food Facts for shop-bought food. Scan a barcode. Take a photo of a plate for an estimate, or of a label. Quick add, water and drinks, your own foods, saved meals, repeat a meal from yesterday.
- [x] Calories, protein, carbs and fat against the targets of the plan's current phase.
- [x] Import a MyFitnessPal export file. You see what's in it first, and it can be taken out again.
- [x] **Coach.** Type or speak naturally. It proposes, you confirm, and each card has an Undo. One message can hold several things ("weighed 81.5, had a chicken wrap").
- [x] It knows your goal, plan, sessions, set notes, food, weigh-ins, check-in results and what you did with its earlier cards.
- [x] It can build a whole new plan with you, and change any part: exercises, sessions, days, phases, targets, goal, rules and check-ins. It can also change what the Insights screen shows.
- [x] Shorter or lighter version of a session for one day, from the coach or by hand.
- [x] Everything the coach can change can also be changed by hand in the Plan tab.
- [x] Mic button where the phone supports it. Optional read-aloud.
- [x] Log something that isn't in your plan, with or without a plan loaded.
- [x] **Starting fresh** (Settings): choose what to clear and up to which day, confirm, then build or load a new plan. Earlier plans are kept, and you can go back to one.
- [x] Move and hide parts of the Today screen. (Round 3 made this press, hold and drag.)

How some of it works, so it isn't a surprise:

- The coach uses the cheapest current Claude model and stops at $0.25 a day. Both can be changed in Vercel (see the README). Writing a new plan is allowed more thinking time, so it's slower and costs a bit more.
- A card is worked out by the app from what the coach sends, not by the coach. Dates, exercise names and weight steps are checked, and unsafe targets are refused.
- The app won't save a calorie target under 1,500. It says to speak to a GP or dietitian instead. That's a rule in the app, not only something the coach is told.
- Photo estimates are marked "estimate" for as long as the entry exists. The photo isn't kept.
- A session you add yourself counts towards your week. (It didn't until round 2.)

Could not be checked from here:

- **Real Claude replies.** There's no API key here, so everything was tested against a stand-in that answers in the same format. How well it understands you is the first thing to try.
- **On a real iPhone:** the mic, read-aloud, the camera and barcode focus, and how the keyboard sits against the message box. Reports disagree on whether speech works in web apps added to the home screen. If it doesn't, the button opens the keyboard, which has a mic of its own.
- **A real MyFitnessPal file.** Their export needs their paid plan. The reader was written from published descriptions of the format and tested with made-up files. Don't pay just for this.

### Part 2: body and photos

Done:

- [x] **Body screen** (Progress → Body): weight, body scans, blood pressure, rows, swim tests and sleep, each charted over the last month, this plan or everything. Touch a chart to read any day.
- [x] **InBody upload:** a photo or PDF is read into the form, or a CSV file is read on the phone. You check every number, and nothing saves until you tap Save. If the figures don't agree with each other, it says so.
- [x] **Progress photos** (Progress → Photos): front, side and back, in a private folder only your login can open. Compare any two days side by side. Deleting removes the picture itself.
- [x] A comment on two photos, only when you ask for it.
- [x] Export and import include the photos. With photos the export is a .zip, without any it's a .json as before.
- [x] Clearing practice data can take photos too. It's off unless you tick it.

How some of it works, so it isn't a surprise:

- Weight is shown as a 7-day average, because a single day moves with food and water. The dots are the actual weigh-ins.
- Reading an InBody photo or PDF costs a little Claude credit and counts towards the daily limit. A CSV costs nothing and goes nowhere.
- Photos are shrunk to 1,280 pixels on the long side, about 0.2 MB each. The free 1 GB would hold thousands.
- Photos need signal, both to add and to look at. They're never kept on the phone.
- A photo comment is checked again before you see it: any sentence with a body-fat figure, a weight or a score is taken out. The comment isn't kept.

Could not be checked from here:

- **A real InBody CSV.** InBody doesn't publish the layout, so the reader looks for column names loosely. It was tested with two made-up files in the layouts described online. If yours isn't read, send the first line of the file (just the headings).
- **Real photo storage.** The rules on the private folder were tested on a normal database, and the uploads against a stand-in. The first real upload is the test.
- **On a real iPhone:** taking a photo from inside the app, and saving a large .zip through the share sheet.

### Part 3: Garmin and dashboards

Done:

- [x] **Garmin** (Settings → Garmin) through its official Personal API: activities, sleep, resting heart rate, HRV, steps, calories burned, stress and Body Battery. It fetches by itself when you open the app, every 3 hours at most. No unofficial libraries, and it never asks for your Garmin password.
- [x] Activities find the session they belong to. You can change that, log one you missed in a tap, or leave it out.
- [x] A reminder two weeks before the Garmin key runs out, and a clear message if it stops working.
- [x] **One dashboard** (Progress) for training, strength, weight, food against calories burned, sleep and recovery, and body composition, by week, month or the whole plan. (Rebuilt in round 3. The week and month views are still there, under "Look back".)
- [x] **Weekly check-in**, Sunday to Wednesday: what you did, what changed, and one suggestion you can carry out or leave. It uses fixed rules, not Claude, so it costs nothing and works with no signal.
- [x] Spots lifts that have stopped going up, offers a lighter session after a rough night and a lighter week when the signs add up, and reworks a missed week.
- [x] The coach sees the same figures, and can propose a lighter week or moving the plan back.

How some of it works, so it isn't a surprise:

- An activity is matched by day and by kind (weights to weights, a class to a class). If two could fit, the nearest in time wins. A link you set yourself is never changed.
- Each fetch goes back 7 days before the last one, because Garmin corrects recent days.
- Averages only use days there are figures for. A day of food counts from 1,000 kcal, today never counts until it's over, and calories burned only count when the watch was on for at least 20 hours.
- A lift is "stuck" when 3 or more sessions over about 3 weeks haven't beaten your best. Lighter days don't count.
- A rough night is under 5 hours' sleep, or two of these: under 6 hours, resting heart rate 7 or more above your usual, low HRV. "Your usual" is your last 4 weeks, once there are 7 days to go on.
- "Do that week again" gives the current phase an extra week and moves everything after it back. It's a normal plan change, so it can be undone.
- The coach is told what kind of activity it was, not the name Garmin gave it, because that name often has your town in it.

Not available from Garmin's Personal API, so not in the app: training readiness, training status, recovery time, race predictions, and sending workouts to the watch.

Could not be checked from here:

- **Real Garmin figures.** There's no key here. The code follows Garmin's published description of the API and was tested against a stand-in built from it.
- **Whether Garmin lets our server in.** Since 4 December 2026 Garmin has answered many cloud servers with an empty error, even with a good key, and hasn't said why. Our server runs in Vercel's Washington DC region, one that somebody has reported working. Settings → Garmin says plainly whether it got in.

If Garmin does refuse: wait a few days and try again first. The fallback, not built, is a small free Google Apps Script that fetches from Google's servers and hands the figures to the app. Other developers have reported that working.

### Part 4: sharing and polish

Done:

- [x] **Share pictures** for a session, a personal best, a week or a month, in the right shape for a story or a post. Dark, yellow, or on a photo of your own. They go to the iPhone's share sheet.
- [x] A share button wherever you'd want one: a finished session, Today, Progress, Lifts and the weekly check-in.
- [x] Your weight, heart rate, calories, sleep, resting heart rate and steps are off unless you turn them on, and only for that one picture. Your notes, places and the names Garmin gives activities are never offered.
- [x] **Personal bests**, worked out from your whole history and shown on Today the day you set one.
- [x] A last pass over every screen, on small and large phones. A heavy weight is always shown in full, only the next session is yellow on Today, and what you saved a second before locking the phone is still there next time with no signal.
- [x] Strava checked. Posting straight to it isn't built: see below.

How some of it works, so it isn't a surprise:

- A personal best is a set that beats every day before it, for weight and reps together, or a tested one-rep max that beats your last. The first time you do a lift isn't one, and neither is anything on a lighter day.
- With no signal there are no personal bests, because the phone only holds 90 days.
- The picture is drawn on the phone and nothing is uploaded. A photo you put behind it isn't kept.
- If the share sheet doesn't open, hold your finger on the picture to save it.

**Posting straight to Strava** (checked December 2026):

- It's possible, but since June 2026 an app can only be registered by someone who pays for Strava. [Strava's own guide](https://developers.strava.com/docs/getting-started/) says "A Strava subscription is a prerequisite for creating an app". It's the normal subscription: US $11.99 a month or $79.99 a year on [Strava's price page](https://www.strava.com/pricing). The last UK price found was £8.99 a month or £54.99 a year, from 2023.
- Even then, it [takes activity files, not pictures](https://developers.strava.com/docs/uploads/). So it would only repeat what Garmin already does for free.
- Free instead: connect Garmin to Strava once, in Garmin Connect, and activities arrive by themselves. To add a picture, save it, then in Strava open the activity, three dots, Edit Activity, Add Photos.
- If it's ever wanted: it needs the subscription, an app registered on Strava, a server function that keeps its secret, and a Connect button in Settings.

Could not be checked from here:

- **On a real iPhone:** the share sheet itself, which apps it offers for a picture, and holding a picture to save it. The pictures were made and checked in a desktop browser at iPhone size.

## Round 2: a real dashboard, a smarter coach and less clutter (live 29 December 2026)

Built in five parts, each put live once it was tested. None of it needs a new database file. The
way Today is laid out, and what you've put away with "Not now", are kept with your other settings.

### Today, the week and the Plan tab

Done:

- [x] **Today is a dashboard.** From the top: the coach's call (train, go easy or rest) with its reasons, today's session with Start, this week against your target, tiles for sleep, recovery, weight and food, and a muscle map.
- [x] **Edit**, at the top of Today and in Settings, shows, hides and moves every part. You pick which tiles show too. The coach can do it for you.
- [x] Everything is a week, Monday to Sunday. Nothing counts in fortnights any more.
- [x] **Plan tab** shows this week. Sessions, phases, goal, check-ins and rules are a tap away. The list of changes is in Settings.

How some of it works, so it isn't a surprise:

- The call and the tiles compare last night and your recent training with your own last 4 weeks. There's no score. If the watch has nothing for last night, it says so and goes by your training.
- When the call is to go easy or rest, buttons on it make today's session lighter, rest today, or say you feel fine and carry on.
- Saved plans still keep their numbers for two weeks, because the first ones were written that way. The app halves them. With an odd number it asks for one more in one week and one fewer in the next.
- To add a widget to Insights: a line in `src/data/home.ts`, what it shows in `src/views/Insights.tsx`, and its name in `server/tools.js`.

### In a session

Done:

- [x] **Swap in one tap** ("machine's busy"): likely alternatives for the same muscles, with weights to start from. It changes today only, unless you pick "From now on". Undo is right there.
- [x] **How to do it** on every exercise the app knows: two drawings and two or three tips. For anything else it asks the coach.
- [x] **Finish screen** with a big Share button, your numbers, any personal bests and what you worked.
- [x] A mic on every box you can type in. In a session, say a whole set: "80 for 8".

How some of it works, so it isn't a surprise:

- The how-to drawings are made by the app itself, so there's no licence to follow, and they work with no signal.
- The mic never saves anything. It fills the box, and you check it.

### The coach

Done:

- [x] It's told about every exercise you've ever logged, every session, and totals for every week or month. If it needs more it can look things up before it answers (every set of a lift, a month's food, old sessions and so on). That only reads.
- [x] **Paperclip:** photos, screenshots, PDFs, CSV, Excel, Word and exports. It says what it found and puts it on a card. Nothing saves until you confirm. Session notes, About you, goals, rules and check-in lists can be filled in from a file too.
- [x] **Suggestions with reasons**, from your own figures. "Not now" hides one for a week.
- [x] **Worth knowing:** one short line a day about your plan, food or recovery. (Replaced in round 3 by insights from your own logs.)
- [x] **Weekly wins** in place of streaks. Good news only.

How some of it works, so it isn't a surprise:

- Suggestions, wins and the daily line are plain rules, not Claude. They cost nothing and work with no signal. They stay quiet when there's too little to go on, so there may be none at first.
- Repeated pain or high blood pressure readings always point to a physio or GP.
- Files go to Claude to be read and aren't stored. Up to 4 at a time, 3 MB each, and 20 pages for a PDF. Reading one uses some of the day's limit. An export the app knows (its own, a plan, MyFitnessPal or InBody) is read on the phone, for free.

### The Food tab

Done:

- [x] **What you could eat:** meals that fit what's left of today's calories and protein, from your own food first.
- [x] **How you're eating:** what's going well, what's missing and what it means for your goal.
- [x] **Why this target:** what your weight trend says about it, and why it changes when it does.

How some of it works, so it isn't a surprise:

- It needs 4 fully logged days before it says anything about how you're eating, and says so until then.
- It never suggests less than 1,500 kcal. It won't suggest a cut in a phase meant for holding steady, within two weeks of the last change, just before the plan lowers it anyway, or when you're already eating under it.
- If you've been eating very little, that comes first, and it points to your GP.

### The muscle map, your body and sharing

Done:

- [x] **Muscle map**, front and back, on Today, after a session and on its own screen. Always marked as an estimate.
- [x] **A body beside your numbers** (Progress → Body). Tap weight, muscle or fat and the part it measures lights up, with its line and what it means.
- [x] Figures for each arm, each leg and the middle, if your scan has them.
- [x] **A story on your own photo**, with the session's numbers and its muscle map. It also works for a week or a month, and on dark or yellow.

How some of it works, so it isn't a surprise:

- The muscle map counts a full set for the main muscle and half for the ones that help. Classes, swims and football have no sets, so they're listed, not guessed at.
- On a shared session, the brightest muscle is the one that session worked most. On a shared week it's the app's usual scale.
- InBody's arm and leg figures are lean weight, which is everything there but fat. So the app doesn't call it muscle.
- Scans added before this don't have the arm and leg figures. Add the photo again to get them.

### Could not be checked from here

- **On a real iPhone:** the mic in the home-screen app, picking files and pasting pictures, the camera, and the share sheet. All of it was tested in a desktop browser at iPhone size.
- **Real Claude replies:** how well it reads your photos, PDFs and InBody sheet, and how well it uses the look-ups. There's no API key here, so it was tested against a stand-in that answers in the same format.
- **Real Garmin figures**, as before.
- **Your own data.** Suggestions, wins and the food analysis were tested on made-up logs, and on the real plan with made-up logs.
- **InBody's own names for the arm and leg columns** in a CSV aren't published, so those are a best guess. A photo of the sheet doesn't depend on them.

## Round 3: one look, Insights, and a fresh start (live 30 December 2026)

Built in parts, each put live once it was tested. None of it needs a new database file.

### The look and the tabs

Done:

- [x] Five tabs: Insights, Progress, Coach, Plan, Food. Insights is the dashboard and replaces Today.
- [x] One colour for each area on every screen: blue for training, orange for food, violet for recovery and teal for your body. The colours were tested for colour blindness, and nothing is said by colour alone.
- [x] The same words for where you are, on Insights, Progress and Plan: "Week 1 of 22", or the start date before it begins. Links between related parts: a goal opens the goal, a phase opens the phases, and a check-in opens the check-ins.
- [x] **New app icon** that reads FAT2FIT, in every size, with new file names so a phone doesn't keep the old one.

### Insights

Done:

- [x] **The week as boxes**, one a day: what you did, or what's planned. A past day with nothing on it says Rest. It never says missed.
- [x] **Your day and week:** one insight about today and one about this week, from your own logs and your watch, put next to your training. They change as your figures do. They're plain rules, not Claude, so they cost nothing.
- [x] **Widgets.** Press and hold one to pick it up, drag it where you want it, and add or take off any of them. "Edit" does the same with buttons. Your layout is saved.
- [x] No figure shows twice unless you add a widget that repeats it.

How some of it works, so it isn't a surprise:

- An insight about the week takes turns by day, so it isn't the same one every morning. There may be none on a day with too little to go on.
- A finger that moves straight away is scrolling. A widget is only picked up once your finger has been still for a moment.

### Progress

Done:

- [x] **Where you started, where you are and where you're heading** at the top, along the plan's phases, with what's coming up.
- [x] A large card each for Training, Strength, Body, Recovery and heart, Food, Photos and History. Each opens its section.
- [x] Body fat, VO2 max, resting heart rate, HRV, sleep, stress, Body Battery and steps, each with its own line and how far it's moved. If there's nothing for one, it says so.
- [x] **Daily VO2 max from Garmin.** Garmin's Personal API has it now. [Garmin's own client](https://pypi.org/project/garmin-connect-personal-api-python/) gained it in version 1.1.0, on 20 November 2026.

How some of it works, so it isn't a surprise:

- "Now" is your last 7 days and "started" is your first 7. It takes two weeks before the two are compared. Body scans and VO2 max are compared one to one.
- Green means it moved the way you'd want. Nothing goes red.
- A watch doesn't work out VO2 max every day. It takes an outdoor run or brisk walk, so the app shows the latest one with its date.

### Plan

Done:

- [x] The week stays day by day. Under it, a box each for each day's numbers, phases (drawn along a line), sessions, goal, check-ins and rules, with the detail behind a tap.
- [x] **Upload a plan** in one tap, from a file made for this app, a PDF, Word file, spreadsheet or photo. You see it before it replaces yours, and you can go back to the old one.

How some of it works, so it isn't a surprise:

- A file made for this app, or an export, is read on the phone for free. Anything else is copied out by Claude, so it needs the coach on and uses a little of the day's limit.
- What your document doesn't say is never made up. Daily numbers are carried over from the plan you're on, and it tells you, or you're asked for them.

### Coach and Food

Done:

- [x] The chat opens at the newest message and stays there as replies arrive. If you've scrolled up to read, it leaves you be and shows a "New reply" button.
- [x] Breakfast, Lunch, Dinner, Snacks, Drinks and "What you could eat" are shut to begin with. Each shows its total and has a + to add to it. One you had open is still open when you come back from adding to it.

### Starting fresh

Done:

- [x] **One screen** (Settings → Start fresh), four steps: keep a copy, choose what to erase, erase it, load your new plan. Nothing goes until you press the button and then confirm the list.
- [x] It all turns on day one, the date you pick. Only things from before it can be erased. From that day on nothing older counts, even if you kept it or Garmin sends it again.
- [x] A plan that starts on 1 January calls that day week 1, and your weight and progress start from your first new entry.

How some of it works, so it isn't a surprise:

- A plan can start on any day. The days up to the first Sunday are week 1.
- You can start a plan you already have part of the way through, from one of its later phases.
- "Your usual" for sleep and heart rate still looks at the weeks before day one, so the app can tell from the first day when to ease off.

### Could not be checked from here

- **On a real iPhone:** press-and-hold dragging, the chat with the real keyboard, the file picker, and how the icon looks on the Home Screen. All of it was tested in a desktop browser at iPhone size. The iPhone keeps the icon it was given, so the app may have to be taken off the Home Screen and added again.
- **Copying a plan out of a real document.** There's no API key here, so it was tested against a stand-in that answers in the same format. Check each number in the preview.
- **Garmin's daily VO2 max**, and the rest of Garmin, as before.
- **Your own data.** It was all tested on made-up logs, and on the real plan with made-up logs.

## Not in this version

Friends feed, other users, sending workouts to the watch.
