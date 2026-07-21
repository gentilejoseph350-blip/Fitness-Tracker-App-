import json

# ------- helper builders -------
def work(sets, reps, kg=None, pct=None, kgRange=None, label="work", note=None):
    seg = {"label": label, "sets": sets, "reps": reps}
    seg["kg"] = kg
    seg["pct"] = pct
    seg["kgRange"] = kgRange
    if note: seg["note"] = note
    return seg

def lift(segments, note=None, mode="work"):
    d = {"segments": segments}
    if note: d["note"] = note
    return d

# ---------- SESSION TEMPLATES ----------
def acc(name, scheme, note=None):
    a = {"name": name, "scheme": scheme}
    if note: a["note"] = note
    return a

templates = {
 "1": {
  "A": {"slot":"A","name":"Squat Strength","focus":"Lower Body","duration":55,"mainLift":"squat","mainLiftName":"Back Squat",
        "accessories":[acc("Romanian Deadlift","3×8-10","Controlled eccentric"),acc("Bulgarian Split Squat","3×8/leg"),acc("Leg Curl","3×10-12"),acc("Standing Calf Raise","3×12-15")]},
  "B": {"slot":"B","name":"Push / Bench","focus":"Upper Body","duration":50,"mainLift":"bench","mainLiftName":"Bench Press",
        "accessories":[acc("Overhead Press","3×6-8"),acc("Incline DB Press","3×8-10"),acc("Cable Lateral Raise","3×12-15"),acc("Triceps Rope Pushdown","3×10-12")]},
  "C": {"slot":"C","name":"Athletic Conditioning","focus":"Conditioning","duration":40,"mainLift":None,
        "conditioning":{"description":"Interval-based, not steady state. Rotate weekly between the two formats.",
          "formats":["Sled/Bike Sprint Intervals — 8-10 rounds of 20-30s max effort, 60-90s rest",
                     "Mixed Circuit — 4 rounds: KB swings ×15, box jumps ×8, battle ropes 30s, plank 45s (90s rest)"]}},
  "D": {"slot":"D","name":"Posterior Chain","focus":"Lower Body","duration":55,"mainLift":"deadlift","mainLiftName":"Deadlift",
        "accessories":[acc("Front Squat or Leg Press","3×8-10"),acc("Walking Lunge","3×10/leg"),acc("Hip Thrust","3×10-12"),acc("Hanging Leg Raise","3×12-15")]},
  "E": {"slot":"E","name":"Pull + Arms/Shoulders","focus":"Upper Body","duration":50,"mainLift":"pullup","mainLiftName":"Weighted Pull-ups",
        "accessories":[acc("Barbell Row","3×8-10"),acc("Face Pull","3×12-15"),acc("DB Bicep Curl","3×10-12"),acc("Rear Delt Fly","2×12-15")]},
 },
 "2": {
  "A": {"slot":"A","name":"Squat Strength/Power","focus":"Lower Body","duration":55,"mainLift":"squat","mainLiftName":"Back Squat",
        "accessories":[acc("Box Jump or Jump Squat","4×3","Explosive, full recovery"),acc("Romanian Deadlift","3×6-8"),acc("Bulgarian Split Squat","2×8/leg"),acc("Standing Calf Raise","2×12-15")]},
  "B": {"slot":"B","name":"Push Strength/Power","focus":"Upper Body","duration":50,"mainLift":"bench","mainLiftName":"Bench Press",
        "accessories":[acc("Plyo Push-up or Med Ball Chest Pass","4×3-5","Explosive"),acc("Overhead Press","3×5-6"),acc("Cable Lateral Raise","2×12-15"),acc("Triceps Rope Pushdown","2×10-12")]},
  "C": {"slot":"C","name":"Power & Speed","focus":"Conditioning","duration":40,"mainLift":None,
        "conditioning":{"description":"Sharper, sport-like output.",
          "formats":["6-8 × 20m sprint/shuttle repeats, full recovery (90-120s)",
                     "Agility ladder + change-of-direction circuit, 5 rounds, 60s work/60s rest"]}},
  "D": {"slot":"D","name":"Posterior Chain/Power","focus":"Lower Body","duration":55,"mainLift":"deadlift","mainLiftName":"Deadlift",
        "accessories":[acc("Broad Jump","4×3","Explosive"),acc("Front Squat","3×5-6"),acc("Hip Thrust","2×8-10"),acc("Hanging Leg Raise","2×12-15")]},
  "E": {"slot":"E","name":"Pull + Power","focus":"Upper Body","duration":50,"mainLift":"pullup","mainLiftName":"Weighted Pull-ups",
        "accessories":[acc("Explosive Row (fast concentric)","4×5"),acc("Face Pull","2×12-15"),acc("DB Bicep Curl","2×10-12")]},
 },
 "3": {
  "A": {"slot":"A","name":"Squat","focus":"Lower Body","duration":45,"mainLift":"squat","mainLiftName":"Back Squat",
        "accessories":[acc("Leg Press or Split Squat","2×10"),acc("Leg Curl","2×10-12")]},
  "B": {"slot":"B","name":"Push","focus":"Upper Body","duration":40,"mainLift":"bench","mainLiftName":"Bench Press",
        "accessories":[acc("Overhead Press","2×6-8"),acc("Lateral Raise","2×12-15")]},
  "C": {"slot":"C","name":"Fat-Loss Intervals","focus":"Conditioning","duration":45,"mainLift":None,
        "conditioning":{"description":"Higher work-to-rest ratio for extra calorie burn, capped under 45 min.",
          "formats":["10-12 rounds: 30s hard effort (sprint/bike/sled), 45s rest — optional 5-min bodyweight finisher if energy allows"]}},
  "D": {"slot":"D","name":"Posterior Chain","focus":"Lower Body","duration":45,"mainLift":"deadlift","mainLiftName":"Deadlift",
        "accessories":[acc("Hip Thrust","2×10"),acc("Walking Lunge","2×10/leg")]},
  "E": {"slot":"E","name":"Pull","focus":"Upper Body","duration":40,"mainLift":"pullup","mainLiftName":"Weighted Pull-ups",
        "accessories":[acc("Barbell/Cable Row","2×8-10"),acc("Face Pull + Curl superset","2×12-15 each")]},
 },
}

# ---------- WEEKLY PRESCRIPTIONS ----------
weeks = {}
def W(n, phase, meso, label, squat=None, bench=None, deadlift=None, pullup=None, isDeload=False, isTest=False):
    weeks[n] = {"week":n,"phase":phase,"mesocycle":meso,"label":label,"isDeload":isDeload,"isTest":isTest,
                "lifts":{"squat":squat,"bench":bench,"deadlift":deadlift,"pullup":pullup}}

# ---- PHASE 1 : fixed kg ----
# Mesocycle 1 (1-5)
W(1,1,"M1","Technique & Base",
  squat=lift([work(5,"5",kg=95)],note="Test feel"),
  bench=lift([work(5,"5",kg=75)]),
  deadlift=lift([work(1,"AMRAP",kg=140,note="AMRAP test @ ~140kg to find working max")],note="AMRAP test"),
  pullup=lift([work(1,"max",kgRange=[0,0],note="Bodyweight — baseline max reps")],note="Baseline"))
W(2,1,"M1","Technique & Base",
  squat=lift([work(5,"5",kg=97.5)]), bench=lift([work(5,"5",kg=77.5)]),
  deadlift=lift([work(4,"5",kg=130)]), pullup=lift([work(4,"6-8",kgRange=[0,5])]))
W(3,1,"M1","Technique & Base",
  squat=lift([work(5,"5",kg=100)]), bench=lift([work(5,"5",kg=80)]),
  deadlift=lift([work(4,"5",kg=135)]), pullup=lift([work(4,"6-8",kgRange=[2.5,7.5])]))
W(4,1,"M1","Technique & Base",
  squat=lift([work(5,"5",kg=102.5)]), bench=lift([work(5,"5",kg=82.5)]),
  deadlift=lift([work(4,"5",kg=140)]), pullup=lift([work(4,"6-8",kgRange=[5,10])]))
W(5,1,"M1","Deload",isDeload=True,
  squat=lift([work(3,"5",kg=80)],note="Light"), bench=lift([work(3,"5",kg=65)]),
  deadlift=lift([work(3,"5",kg=110)]), pullup=lift([work(3,"8",kgRange=[0,0],note="Bodyweight only")]))
# Mesocycle 2 (6-10)
W(6,1,"M2","Strength-Hypertrophy",
  squat=lift([work(4,"6",kg=105)]), bench=lift([work(4,"6",kg=85)]),
  deadlift=lift([work(4,"4",kg=145)]), pullup=lift([work(4,"6-8",kgRange=[7.5,12.5])]))
W(7,1,"M2","Strength-Hypertrophy",
  squat=lift([work(4,"6",kg=107.5)]), bench=lift([work(4,"6",kg=87.5)]),
  deadlift=lift([work(4,"4",kg=150)]), pullup=lift([work(4,"6-8",kgRange=[10,15])]))
W(8,1,"M2","Strength-Hypertrophy",
  squat=lift([work(4,"6",kg=110)]), bench=lift([work(4,"6",kg=90)]),
  deadlift=lift([work(4,"4",kg=155)]), pullup=lift([work(4,"6-8",kgRange=[12.5,17.5])]))
W(9,1,"M2","Strength-Hypertrophy",
  squat=lift([work(4,"6",kg=112.5)]), bench=lift([work(4,"6",kg=92.5)]),
  deadlift=lift([work(4,"4",kg=160)]), pullup=lift([work(4,"6-8",kgRange=[15,20])]))
W(10,1,"M2","Deload",isDeload=True,
  squat=lift([work(3,"5",kg=90)]), bench=lift([work(3,"5",kg=72.5)]),
  deadlift=lift([work(3,"5",kg=125)]), pullup=lift([work(3,"10",kgRange=[0,0],note="Bodyweight")]))
# Mesocycle 3 (11-15)
W(11,1,"M3","Strength Focus",
  squat=lift([work(5,"5",kg=115)]), bench=lift([work(5,"5",kg=95)]),
  deadlift=lift([work(5,"3",kg=165)]), pullup=lift([work(4,"5-6",kgRange=[17.5,22.5])]))
W(12,1,"M3","Strength Focus",
  squat=lift([work(5,"5",kg=117.5)]), bench=lift([work(5,"5",kg=97.5)]),
  deadlift=lift([work(5,"3",kg=170)]), pullup=lift([work(4,"5-6",kgRange=[20,25])]))
W(13,1,"M3","Strength Focus",
  squat=lift([work(5,"5",kg=120)]), bench=lift([work(5,"5",kg=100)]),
  deadlift=lift([work(5,"3",kg=175)]), pullup=lift([work(4,"5-6",kgRange=[22.5,27.5])]))
W(14,1,"M3","Strength Focus",
  squat=lift([work(5,"5",kg=122.5)]), bench=lift([work(5,"5",kg=102.5)]),
  deadlift=lift([work(5,"3",kg=180)]), pullup=lift([work(4,"5-6",kgRange=[25,30])]))
W(15,1,"M3","Deload",isDeload=True,
  squat=lift([work(3,"5",kg=100)]), bench=lift([work(3,"5",kg=82.5)]),
  deadlift=lift([work(3,"5",kg=145)]), pullup=lift([work(3,"10",kgRange=[0,0],note="Bodyweight")]))
# Mesocycle 4 (16-20)
W(16,1,"M4","Peak of Phase 1",
  squat=lift([work(4,"5",kg=125)]), bench=lift([work(4,"5",kg=105)]),
  deadlift=lift([work(4,"3",kg=185)]), pullup=lift([work(4,"5",kgRange=[27.5,32.5])]))
W(17,1,"M4","Peak of Phase 1",
  squat=lift([work(4,"4",kg=127.5)]), bench=lift([work(4,"4",kg=107.5)]),
  deadlift=lift([work(4,"3",kg=190)]), pullup=lift([work(4,"5",kgRange=[30,35])]))
W(18,1,"M4","Peak of Phase 1",
  squat=lift([work(3,"4",kg=130)]), bench=lift([work(3,"4",kg=110)]),
  deadlift=lift([work(3,"3",kg=195)]), pullup=lift([work(3,"5",kgRange=[32.5,37.5])]))
W(19,1,"M4","Peak of Phase 1",
  squat=lift([work(3,"3",kg=132.5)]), bench=lift([work(3,"3",kg=112.5)]),
  deadlift=lift([work(3,"2",kg=200)]), pullup=lift([work(1,"max",note="New pull-up max attempt")],note="Max attempt"))
W(20,1,"M4","Test Week",isTest=True,
  squat=lift([],note="New 1RM test"), bench=lift([],note="New 1RM test"),
  deadlift=lift([],note="New 1RM test"), pullup=lift([],note="Max reps test"))

# ---- PHASE 2 : % of 1RM ----
W(21,2,"A","Peak Strength & Power",
  squat=lift([work(4,"5",pct=78)]), bench=lift([work(4,"5",pct=78)]),
  deadlift=lift([work(4,"4",pct=80)]), pullup=lift([work(4,"6",pct=70,note="% of tested added-load")]))
W(22,2,"A","Peak Strength & Power",
  squat=lift([work(4,"5",pct=80)]), bench=lift([work(4,"5",pct=80)]),
  deadlift=lift([work(4,"4",pct=82)]), pullup=lift([work(4,"6",pct=75)]))
W(23,2,"A","Peak Strength & Power",
  squat=lift([work(4,"4",pct=82)]), bench=lift([work(4,"4",pct=82)]),
  deadlift=lift([work(4,"3",pct=84)]), pullup=lift([work(4,"5",pct=80)]))
W(24,2,"A","Peak Strength & Power",
  squat=lift([work(4,"4",pct=84)]), bench=lift([work(4,"4",pct=84)]),
  deadlift=lift([work(4,"3",pct=86)]), pullup=lift([work(4,"5",pct=82)]))
W(25,2,"A","Deload",isDeload=True,
  squat=lift([work(3,"5",pct=65)]), bench=lift([work(3,"5",pct=65)]),
  deadlift=lift([work(3,"5",pct=65)]), pullup=lift([work(3,"8",kgRange=[0,0],note="Bodyweight only")]))
W(26,2,"B","Peak Strength & Power",
  squat=lift([work(4,"3",pct=86)]), bench=lift([work(4,"3",pct=86)]),
  deadlift=lift([work(4,"3",pct=88)]), pullup=lift([work(4,"5",pct=85)]))
W(27,2,"B","Peak Strength & Power",
  squat=lift([work(4,"3",pct=88)]), bench=lift([work(4,"3",pct=88)]),
  deadlift=lift([work(3,"2",pct=90)]), pullup=lift([work(4,"4",pct=88)]))
W(28,2,"B","Peak Strength & Power",
  squat=lift([work(3,"2",pct=90)]), bench=lift([work(3,"2",pct=90)]),
  deadlift=lift([work(3,"2",pct=91)]), pullup=lift([work(3,"4",pct=90)]))
W(29,2,"B","Peak Strength & Power",
  squat=lift([work(3,"2",pct=92)]), bench=lift([work(3,"2",pct=92)]),
  deadlift=lift([work(2,"2",pct=93)]), pullup=lift([work(3,"3",pct=92)]))
W(30,2,"B","Test Week",isTest=True,
  squat=lift([],note="Retest 1RM"), bench=lift([],note="Retest 1RM"),
  deadlift=lift([],note="Retest 1RM"), pullup=lift([],note="Retest max added load"))

# ---- PHASE 3 : top set + backoff, % of 1RM ----
def sbd(top_sets, top_reps, top_pct, bo_sets, bo_reps, bo_pct):
    return lift([work(top_sets, top_reps, pct=top_pct, label="top"),
                work(bo_sets, bo_reps, pct=bo_pct, label="backoff")])
def pull(top_reps, top_pct, note=None):
    segs=[work(1, top_reps, pct=top_pct, label="top"),
          work(2, "8", kgRange=[0,0], label="backoff", note="Lighter / bodyweight backoff")]
    return lift(segs, note=note)

W(31,3,"A","Cut & Reveal",
  squat=sbd(1,"3",85,2,"6",70), bench=sbd(1,"3",85,2,"6",70), deadlift=sbd(1,"3",85,2,"6",70),
  pullup=pull("5",85))
W(32,3,"A","Cut & Reveal",
  squat=sbd(1,"3",86,2,"6",70), bench=sbd(1,"3",86,2,"6",70), deadlift=sbd(1,"3",86,2,"6",70),
  pullup=pull("5",87.5,note="+2.5% (derived)"))
W(33,3,"A","Cut & Reveal",
  squat=sbd(1,"2",88,2,"5",70), bench=sbd(1,"2",88,2,"5",70), deadlift=sbd(1,"2",88,2,"5",70),
  pullup=pull("5",90,note="+2.5% (derived)"))
W(34,3,"A","Cut & Reveal",
  squat=sbd(1,"2",90,2,"5",68), bench=sbd(1,"2",90,2,"5",68), deadlift=sbd(1,"2",90,2,"5",68),
  pullup=pull("5",92.5,note="+2.5% (derived)"))
W(35,3,"A","Deload",isDeload=True,
  squat=lift([work(2,"5",pct=60)]), bench=lift([work(2,"5",pct=60)]), deadlift=lift([work(2,"5",pct=60)]),
  pullup=lift([work(2,"8",kgRange=[0,0],note="Bodyweight")]))
W(36,3,"B","Final Push",
  squat=sbd(1,"2",90,2,"5",70), bench=sbd(1,"2",90,2,"5",70), deadlift=sbd(1,"2",90,2,"5",70),
  pullup=pull("5",95,note="+2.5% from wk34 (derived)"))
W(37,3,"B","Final Push",
  squat=sbd(1,"2",91,2,"4",70), bench=sbd(1,"2",91,2,"4",70), deadlift=sbd(1,"2",91,2,"4",70),
  pullup=pull("5",97.5,note="+2.5% (derived)"))
W(38,3,"B","Final Push",
  squat=sbd(1,"1-2",92,2,"4",68), bench=sbd(1,"1-2",92,2,"4",68), deadlift=sbd(1,"1-2",92,2,"4",68),
  pullup=pull("5",100,note="+2.5% (derived)"))
W(39,3,"B","Final Push",
  squat=sbd(1,"1",93,1,"5",65), bench=sbd(1,"1",93,1,"5",65), deadlift=sbd(1,"1",93,1,"5",65),
  pullup=pull("5",100,note="Hold — focus recovery (derived)"))
W(40,3,"B","Test / Photos",isTest=True,
  squat=lift([],note="Test top single or leave in the tank — your call"),
  bench=lift([],note="Test top single or leave in the tank — your call"),
  deadlift=lift([],note="Test top single or leave in the tank — your call"),
  pullup=lift([],note="Max reps test"))

# ---------- ASSEMBLE ----------
programme = {
  "meta": {
    "version": 1,
    "units": "kg",
    "totalSessions": 200,
    "lifts": [
      {"key":"squat","name":"Back Squat","short":"Squat","type":"barbell"},
      {"key":"bench","name":"Bench Press","short":"Bench","type":"barbell"},
      {"key":"deadlift","name":"Deadlift","short":"Deadlift","type":"barbell"},
      {"key":"pullup","name":"Weighted Pull-up (added load)","short":"Pull-up","type":"addedload"}
    ],
    "slots": ["A","B","C","D","E"]
  },
  "phases": [
    {"id":1,"name":"Phase 1","subtitle":"The Build","weekStart":1,"weekEnd":20,"targetMode":"fixed","sessions":100,"calories":"~3,050–3,100/day","retestWeek":20},
    {"id":2,"name":"Phase 2","subtitle":"Peak Strength & Power","weekStart":21,"weekEnd":30,"targetMode":"percent","sessions":50,"calories":"~2,850–2,950/day","retestWeek":30},
    {"id":3,"name":"Phase 3","subtitle":"Cut & Reveal","weekStart":31,"weekEnd":40,"targetMode":"percent","sessions":50,"calories":"~2,250–2,350/day","retestWeek":40}
  ],
  "templates": templates,
  "weeks": [weeks[i] for i in range(1,41)]
}

import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JSON_PATH = os.path.join(ROOT, "data", "programme.json")
JS_PATH = os.path.join(ROOT, "js", "programme.js")

# human-readable canonical data
with open(JSON_PATH, "w") as f:
    json.dump(programme, f, indent=1, ensure_ascii=False)

# shipped JS module (global, no build step / no fetch needed — works from file:// too)
_js = "/* Auto-generated by scripts/build-programme.py from the Phase 1 & Phase 2/3 plans. Do not edit by hand. */\n"
_js += "window.PROGRAMME = " + json.dumps(programme, ensure_ascii=False, separators=(",", ":")) + ";\n"
with open(JS_PATH, "w") as f:
    f.write(_js)

# ---------- VERIFY ----------
def phase_of(w):
    return 1 if w<=20 else (2 if w<=30 else 3)
counts={1:0,2:0,3:0}
session_ids=[]
main_by_slot={}
for wk in programme["weeks"]:
    ph=str(wk["phase"])
    for slot in ["A","B","C","D","E"]:
        counts[wk["phase"]]+=1
        session_ids.append(f"w{wk['week']}-{slot}")
        t=templates[ph][slot]
        main_by_slot.setdefault(slot,set()).add(t["mainLift"])
print("Phase counts:",counts,"total",sum(counts.values()))
print("Unique session ids:",len(set(session_ids)))
print("Main lift by slot:",{k:sorted(str(x) for x in v) for k,v in main_by_slot.items()})
# check every non-C main lift week has a prescription (except test weeks may be empty)
missing=[]
for wk in programme["weeks"]:
    ph=str(wk["phase"])
    for slot in ["A","B","C","D","E"]:
        t=templates[ph][slot]
        ml=t["mainLift"]
        if ml is None: continue
        pres=wk["lifts"][ml]
        if pres is None:
            missing.append((wk["week"],slot,ml))
print("Missing prescriptions:",missing)
print("Wrote:", JSON_PATH, "(", os.path.getsize(JSON_PATH), "bytes )")
print("Wrote:", JS_PATH, "(", os.path.getsize(JS_PATH), "bytes )")
