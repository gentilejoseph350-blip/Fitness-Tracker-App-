/* exercises.ts — the exercises the app knows by name: which muscles each one works, what kit it
   needs and what can stand in for it. The muscle map, quick swaps and how-tos all use this list,
   so they agree. Which muscles an exercise works is the usual coaching view, not a measurement of
   yours, so anything built on it is labelled an estimate. Pure functions, no app state. */
import type { Load, PlanItem, Unit } from "./plan";

export type Muscle = "chest" | "shoulders" | "rear" | "biceps" | "triceps" | "forearms" | "abs" | "upper_back" | "lats" | "lower_back" | "glutes" | "quads" | "hamstrings" | "calves";
/** Top to toe, with where each one is for anyone who hasn't met the word. */
export const MUSCLES: Record<Muscle, { name: string; where: string }> = {
  chest: { name: "Chest", where: "" },
  shoulders: { name: "Shoulders", where: "front and side" },
  rear: { name: "Rear shoulders", where: "the back of your shoulders" },
  upper_back: { name: "Upper back", where: "between and above your shoulder blades" },
  lats: { name: "Lats", where: "the sides of your back" },
  lower_back: { name: "Lower back", where: "" },
  biceps: { name: "Biceps", where: "front of your upper arm" },
  triceps: { name: "Triceps", where: "back of your upper arm" },
  forearms: { name: "Forearms", where: "" },
  abs: { name: "Abs", where: "your stomach and sides" },
  glutes: { name: "Glutes", where: "your bum" },
  quads: { name: "Quads", where: "front of your thighs" },
  hamstrings: { name: "Hamstrings", where: "back of your thighs" },
  calves: { name: "Calves", where: "" },
};
export const MUSCLE_IDS = Object.keys(MUSCLES) as Muscle[];

export type Kit = "Barbell" | "Dumbbells" | "Kettlebell" | "Machine" | "Cable" | "Band" | "Bodyweight" | "Bench";
export interface Known {
  name: string;
  /** The muscles it's mainly for (a set counts in full) and the ones that help (half). */
  main: Muscle[]; also: Muscle[];
  /** Exercises in the same family can stand in for each other. */
  family: string;
  kit: Kit; load: Load; unit: Unit;
  /** The figures and tips in lib/howto.ts. */
  how: string;
}

/* One line each: name | other names it goes by | mainly works | also works | family | kit | weight |
   how-to picture. Looked up from the top down, so the more exact names come first. Names are
   compared in small letters with everything but letters and numbers taken out: "Pull-ups" is
   "pull ups". */
const LIST: [string, RegExp, string, string, string, Kit, Load, string, Unit?][] = [
  // ---- calves first, because "leg press calf raise" isn't a leg press ----
  ["Leg press calf raise", /leg press.*(calf|calves)|(calf|calves).*leg press/, "calves", "", "calves", "Machine", "kg", "calf"],
  ["Seated calf raise", /seated (calf|calves)/, "calves", "", "calves", "Machine", "kg", "seatedcalf"],
  ["Standing calf raise", /(calf|calves|heel) raise|(calf|calves) press/, "calves", "", "calves", "Machine", "kg", "calf"],
  // ---- squats and lunges ----
  ["Bulgarian split squat", /bulgarian|rear foot elevated/, "quads glutes", "hamstrings", "lunge", "Dumbbells", "per_hand", "splitsquat"],
  ["Split squat", /split squat/, "quads glutes", "hamstrings", "lunge", "Dumbbells", "per_hand", "lunge"],
  ["Walking lunge", /walking lunge/, "quads glutes", "hamstrings", "lunge", "Dumbbells", "per_hand", "lunge"],
  ["Reverse lunge", /lunge/, "quads glutes", "hamstrings", "lunge", "Dumbbells", "per_hand", "lunge"],
  ["Step-up", /step ups?\b/, "quads glutes", "hamstrings", "lunge", "Dumbbells", "per_hand", "stepup"],
  ["Thruster", /thruster/, "quads shoulders", "glutes triceps", "power", "Barbell", "kg", "thruster"],
  ["Wall ball", /wall ?ball/, "quads shoulders", "glutes triceps", "power", "Bodyweight", "kg", "thruster"],
  ["Overhead squat", /overhead squat/, "quads glutes", "shoulders upper_back abs", "power", "Barbell", "kg", "squat"],
  ["Front squat", /front squat/, "quads glutes", "abs upper_back", "squat", "Barbell", "kg", "frontsquat"],
  ["Goblet squat", /goblet/, "quads glutes", "abs", "squat", "Dumbbells", "kg", "goblet"],
  ["Box squat", /box squat/, "quads glutes", "hamstrings lower_back", "squat", "Barbell", "kg", "boxsquat"],
  ["Hack squat", /hack squat/, "quads", "glutes", "squat", "Machine", "kg", "hacksquat"],
  ["Smith machine squat", /smith.*squat|squat.*smith/, "quads glutes", "", "squat", "Machine", "kg", "squat"],
  ["Bodyweight squat", /(air|body ?weight|jump) squat|squat jump/, "quads glutes", "", "squat", "Bodyweight", "none", "airsquat"],
  ["Back squat", /squat/, "quads glutes", "hamstrings lower_back", "squat", "Barbell", "kg", "squat"],
  ["Leg press", /leg press/, "quads glutes", "hamstrings", "squat", "Machine", "kg", "legpress"],
  ["Leg extension", /(leg|knee|quad) extension/, "quads", "", "quads", "Machine", "kg", "legextension"],
  ["Box jump", /box jump/, "quads glutes", "calves", "power", "Bodyweight", "none", "stepup"],
  ["Wall sit", /wall sit/, "quads", "glutes", "quads", "Bodyweight", "none", "wallsit", "seconds"],
  ["Sled push", /sled|prowler/, "quads glutes", "calves", "carry", "Machine", "kg", "sled"],
  // ---- back of the legs, and picking things up ----
  ["Dumbbell Romanian deadlift", /(dumbbell|db) (romanian|rdl)|(dumbbell|db).*stiff/, "hamstrings glutes", "lower_back forearms", "hinge", "Dumbbells", "per_hand", "dbrdl"],
  ["Romanian deadlift", /romanian|\brdls?\b|stiff leg/, "hamstrings glutes", "lower_back forearms", "hinge", "Barbell", "kg", "rdl"],
  ["Trap bar deadlift", /(trap|hex) bar/, "quads glutes hamstrings", "lower_back upper_back forearms", "hinge", "Barbell", "kg", "deadlift"],
  ["Sumo deadlift", /sumo/, "glutes hamstrings quads", "lower_back upper_back forearms", "hinge", "Barbell", "kg", "deadlift"],
  ["Deadlift", /dead ?lift/, "glutes hamstrings lower_back", "quads upper_back forearms", "hinge", "Barbell", "kg", "deadlift"],
  ["Good morning", /good morning/, "hamstrings lower_back", "glutes", "hinge", "Barbell", "kg", "goodmorning"],
  ["Back extension", /back extension|hyper ?extension|back raise|superman/, "lower_back glutes", "hamstrings", "hinge", "Bench", "none", "backextension"],
  ["Hip thrust", /hip thrust/, "glutes", "hamstrings", "glutes", "Barbell", "kg", "hipthrust"],
  ["Glute bridge", /glute bridge|hip bridge/, "glutes", "hamstrings", "glutes", "Bodyweight", "none", "bridge"],
  ["Cable pull-through", /pull through/, "glutes hamstrings", "", "glutes", "Cable", "kg", "rdl"],
  ["Hip abduction", /abduct|clam ?shell|band walk/, "glutes", "", "glutes", "Machine", "kg", "abduction"],
  ["Glute kickback", /(glute|leg) kick ?back/, "glutes", "", "glutes", "Cable", "kg", "glutekickback"],
  ["Kettlebell swing", /swing/, "glutes hamstrings", "lower_back shoulders", "hinge", "Kettlebell", "kg", "swing"],
  ["Seated leg curl", /seated (leg|hamstring) curl/, "hamstrings", "", "legcurl", "Machine", "kg", "seatedlegcurl"],
  ["Nordic curl", /nordic/, "hamstrings", "", "legcurl", "Bodyweight", "none", "nordic"],
  ["Lying leg curl", /(leg|hamstring|ham) curl/, "hamstrings", "", "legcurl", "Machine", "kg", "legcurl"],
  // ---- pressing overhead and round the shoulders (before "press") ----
  ["Landmine press", /landmine press/, "shoulders", "chest triceps", "overhead", "Barbell", "kg", "landmine"],
  ["Machine shoulder press", /machine (shoulder|overhead) press|(shoulder|overhead) press machine/, "shoulders", "triceps", "overhead", "Machine", "kg", "machineshoulder"],
  ["Seated dumbbell shoulder press", /(dumbbell|db).*(shoulder|overhead) press|(shoulder|overhead) press.*(dumbbell|db)|arnold/, "shoulders", "triceps", "overhead", "Dumbbells", "per_hand", "dbshoulder"],
  ["Push press", /push press|push jerk|split jerk/, "shoulders", "triceps quads", "overhead", "Barbell", "kg", "ohp"],
  ["Handstand push-up", /hand ?stand|pike push/, "shoulders", "triceps", "overhead", "Bodyweight", "none", "pushup"],
  ["Overhead press", /(overhead|shoulder|military|strict) press|\bohp\b/, "shoulders", "triceps abs", "overhead", "Barbell", "kg", "ohp"],
  ["Cable rear delt fly", /cable (rear|reverse).*(fly|flye)/, "rear", "upper_back", "rear", "Cable", "kg", "facepull"],
  ["Reverse pec deck", /reverse (pec|machine|fly machine)|rear delt machine/, "rear", "upper_back", "rear", "Machine", "kg", "reversepec"],
  ["Rear delt fly", /rear delt|reverse (fly|flye)|bent over (lateral|fly)/, "rear", "upper_back", "rear", "Dumbbells", "per_hand", "rearfly"],
  ["Face pull", /face pull/, "rear upper_back", "", "rear", "Cable", "kg", "facepull"],
  ["Band pull-apart", /pull apart/, "rear upper_back", "", "rear", "Band", "none", "pullapart"],
  ["Machine lateral raise", /machine (lateral|side) raise/, "shoulders", "", "sideraise", "Machine", "kg", "lateral"],
  ["Cable lateral raise", /cable (lateral|side)/, "shoulders", "", "sideraise", "Cable", "kg", "cablelateral"],
  ["Dumbbell lateral raise", /(lateral|side) raise/, "shoulders", "", "sideraise", "Dumbbells", "per_hand", "lateral"],
  ["Front raise", /front raise/, "shoulders", "", "sideraise", "Dumbbells", "per_hand", "frontraise"],
  ["Upright row", /upright row/, "shoulders upper_back", "biceps", "sideraise", "Barbell", "kg", "uprightrow"],
  // ---- triceps (before "bench" and "press") ----
  ["Close-grip bench", /close grip (bench|press)/, "triceps chest", "shoulders", "dip", "Barbell", "kg", "bench"],
  ["Bench dip", /bench dip/, "triceps", "chest shoulders", "dip", "Bench", "none", "benchdip"],
  ["Machine dip", /machine dip|dip machine|assisted dip/, "triceps chest", "shoulders", "dip", "Machine", "kg", "dip"],
  ["Dips", /\bdips?\b/, "chest triceps", "shoulders", "dip", "Bodyweight", "added", "dip"],
  ["Overhead cable triceps extension", /(overhead|cable).*tricep.*extension|overhead extension/, "triceps", "", "triceps", "Cable", "kg", "overheadtriceps"],
  ["Skull crusher", /skull|lying tricep|french press/, "triceps", "", "triceps", "Barbell", "kg", "skullcrusher"],
  ["Triceps kickback", /kick ?back/, "triceps", "", "triceps", "Dumbbells", "per_hand", "kickback"],
  ["Bar pushdown", /(bar|v bar|straight bar) (push|press) ?down/, "triceps", "", "triceps", "Cable", "kg", "pushdown"],
  ["Rope pushdown", /(push|press) ?down/, "triceps", "", "triceps", "Cable", "kg", "pushdown"],
  ["Triceps extension", /tricep.*(extension|press)/, "triceps", "", "triceps", "Dumbbells", "kg", "overheadtriceps"],
  // ---- chest ----
  ["Incline machine press", /incline.*machine|machine.*incline/, "chest", "shoulders triceps", "chest", "Machine", "kg", "machinepress"],
  ["Incline dumbbell press", /incline.*(dumbbell|db)|(dumbbell|db).*incline (bench|press)/, "chest", "shoulders triceps", "chest", "Dumbbells", "per_hand", "inclinedb"],
  ["Incline bench press", /incline (bench|press|barbell)/, "chest", "shoulders triceps", "chest", "Barbell", "kg", "inclinebench"],
  ["Machine chest press", /(machine|seated) (chest|bench) press|chest press machine|^chest press$/, "chest", "triceps shoulders", "chest", "Machine", "kg", "machinepress"],
  ["Dumbbell bench press", /(dumbbell|db).*(bench|chest|floor) press|(dumbbell|db) press/, "chest", "triceps shoulders", "chest", "Dumbbells", "per_hand", "dbbench"],
  ["Pec deck", /pec ?deck|machine fly|chest fly machine/, "chest", "", "chest", "Machine", "kg", "pecdeck"],
  ["Cable fly", /cable (chest )?(fly|flye|cross ?over)|cross ?over/, "chest", "", "chest", "Cable", "kg", "cablefly"],
  ["Dumbbell fly", /\bfl(y|ye|ies|yes)\b/, "chest", "", "chest", "Dumbbells", "per_hand", "dbfly"],
  ["Push-up", /(push|press) ups?\b/, "chest", "triceps shoulders abs", "chest", "Bodyweight", "none", "pushup"],
  ["Bench press", /bench|floor press|chest press/, "chest", "triceps shoulders", "chest", "Barbell", "kg", "bench"],
  // ---- pulling down ----
  ["Straight-arm pulldown", /(straight|stiff) arm|pull ?over/, "lats", "", "pulldown", "Cable", "kg", "straightarm"],
  ["Neutral-grip pulldown", /(neutral|close|v) ?(grip|bar)? pull ?down/, "lats", "biceps upper_back", "pulldown", "Cable", "kg", "pulldown"],
  ["Lat pulldown", /pull ?down/, "lats", "biceps upper_back", "pulldown", "Cable", "kg", "pulldown"],
  ["Assisted pull-ups", /assisted (pull|chin)/, "lats", "biceps upper_back", "pulldown", "Machine", "none", "pullup"],
  ["Chin-ups", /chin ?ups?\b/, "lats biceps", "upper_back", "pulldown", "Bodyweight", "added", "pullup"],
  ["Pull-ups", /pull ?ups?\b|muscle ?ups?\b/, "lats", "biceps upper_back", "pulldown", "Bodyweight", "added", "pullup"],
  // ---- rowing ----
  ["Chest-supported row", /(chest|incline) (supported )?row|seal row|incline.*row/, "upper_back lats", "rear biceps", "row", "Dumbbells", "kg", "chestrow"],
  ["One-arm dumbbell row", /(one|single|1) arm.*row|(dumbbell|db) row|kroc/, "lats upper_back", "biceps rear", "row", "Dumbbells", "per_hand", "onearmrow"],
  ["Seated cable row", /(cable|seated|low) row/, "upper_back lats", "biceps rear", "row", "Cable", "kg", "cablerow"],
  ["Machine row", /machine row|row machine|hammer strength row|plate loaded row/, "upper_back lats", "biceps rear", "row", "Machine", "kg", "cablerow"],
  ["Inverted row", /inverted row|ring row|body ?weight row/, "upper_back lats", "biceps rear", "row", "Bodyweight", "none", "invertedrow"],
  ["Barbell row", /(barbell|bent over|bent|pendlay|t bar|yates).*row|\bbb row/, "upper_back lats", "biceps rear lower_back", "row", "Barbell", "kg", "barbellrow"],
  ["Shrug", /shrug/, "upper_back", "forearms", "row", "Dumbbells", "per_hand", "shrug"],
  // ---- biceps and forearms ----
  ["Rope hammer curl", /(rope|cable) hammer/, "biceps forearms", "", "curl", "Cable", "kg", "cablecurl"],
  ["Hammer curl", /hammer/, "biceps forearms", "", "curl", "Dumbbells", "per_hand", "hammercurl"],
  ["Reverse curl", /reverse (ez |barbell |bar )?curl/, "forearms biceps", "", "curl", "Barbell", "kg", "barbellcurl"],
  ["Wrist curl", /wrist|forearm/, "forearms", "", "curl", "Dumbbells", "per_hand", "wristcurl"],
  ["Preacher curl", /preacher/, "biceps", "forearms", "curl", "Barbell", "kg", "preacher"],
  ["Machine curl", /machine (bicep |biceps )?curl/, "biceps", "", "curl", "Machine", "kg", "preacher"],
  ["Cable curl", /cable (bicep |biceps )?curl|bayesian/, "biceps", "forearms", "curl", "Cable", "kg", "cablecurl"],
  ["Incline dumbbell curl", /incline (dumbbell |db )?curl/, "biceps", "forearms", "curl", "Dumbbells", "per_hand", "inclinecurl"],
  ["EZ-bar curl", /\bez\b/, "biceps", "forearms", "curl", "Barbell", "kg", "barbellcurl"],
  ["Barbell curl", /barbell curl/, "biceps", "forearms", "curl", "Barbell", "kg", "barbellcurl"],
  ["Dumbbell curl", /curl(?! ?up)/, "biceps", "forearms", "curl", "Dumbbells", "per_hand", "dbcurl"],
  // ---- middle ----
  ["Side plank", /side plank/, "abs", "", "abs", "Bodyweight", "none", "sideplank", "seconds"],
  ["Plank", /plank/, "abs", "", "abs", "Bodyweight", "none", "plank", "seconds"],
  ["Hollow hold", /hollow|l sit/, "abs", "", "abs", "Bodyweight", "none", "deadbug", "seconds"],
  ["Hanging leg raise", /hanging|toes to bar/, "abs", "forearms", "abs", "Bodyweight", "none", "hanginglegraise"],
  ["Captain's chair knee raise", /captain|knee raise/, "abs", "", "abs", "Bodyweight", "none", "kneeraise"],
  ["Lying leg raise", /leg raise/, "abs", "", "abs", "Bodyweight", "none", "reversecrunch"],
  ["Reverse crunch", /reverse crunch/, "abs", "", "abs", "Bodyweight", "none", "reversecrunch"],
  ["Cable crunch", /cable crunch|kneeling crunch/, "abs", "", "abs", "Cable", "kg", "cablecrunch"],
  ["Machine crunch", /machine crunch|crunch machine|ab machine/, "abs", "", "abs", "Machine", "kg", "cablecrunch"],
  ["Ab wheel rollout", /ab wheel|roll ?outs?\b/, "abs", "lats", "abs", "Bodyweight", "none", "abwheel"],
  ["Dead bug", /dead bug|bird dog/, "abs", "", "abs", "Bodyweight", "none", "deadbug"],
  ["Russian twist", /russian twist|wood ?chop|pallof|oblique/, "abs", "", "abs", "Bodyweight", "none", "twist"],
  ["Sit-up", /sit ups?\b|crunch|v ups?\b|ghd/, "abs", "", "abs", "Bodyweight", "none", "crunch"],
  ["Mountain climber", /mountain climber/, "abs", "shoulders quads", "abs", "Bodyweight", "none", "plank"],
  // ---- whole body ----
  ["Farmer's carry", /farmer|suitcase carry|carry|carries/, "forearms upper_back", "abs", "carry", "Dumbbells", "per_hand", "carry", "metres"],
  ["Power clean", /clean/, "glutes hamstrings upper_back", "quads shoulders", "power", "Barbell", "kg", "deadlift"],
  ["Snatch", /snatch/, "glutes hamstrings shoulders", "quads upper_back", "power", "Barbell", "kg", "deadlift"],
  ["Burpee", /burpee/, "chest quads", "shoulders triceps", "power", "Bodyweight", "none", "pushup"],
  ["Turkish get-up", /get ups?\b/, "shoulders abs", "glutes", "power", "Kettlebell", "kg", "lunge"],
];
const split = (s: string) => (s ? s.split(" ") : []) as Muscle[];
export const KNOWN: Known[] = LIST.map(([name, , main, also, family, kit, load, how, unit]) => ({ name, main: split(main), also: split(also), family, kit, load, how, unit: unit || "reps" }));

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const seen = new Map<string, Known | null>();
/** What the app knows about an exercise with that name, however it's written, or null. */
export function known(name: string): Known | null {
  const n = plain(name);
  if (!seen.has(n)) { const exact = KNOWN.findIndex((k) => plain(k.name) === n), at = exact >= 0 ? exact : LIST.findIndex(([, is]) => is.test(n)); seen.set(n, KNOWN[at] || null); }
  return seen.get(n)!;
}

/** Words that make it a different angle on the same lift, or a much harder one. A stand-in
    without them comes first. */
const twists = (name: string) => (name.toLowerCase().match(/incline|decline|close|wide|single|one-|reverse|sumo|front|deficit|paused/g)?.length || 0) + (/handstand|nordic|pistol|muscle-up/i.test(name) ? 3 : 0);
/** What could stand in for an exercise, best match first: the ones your plan already lists, then
    others that work the same muscles, on different kit first because the usual reason is that
    something's busy. `not` = already in the session. */
export function standIns(item: Pick<PlanItem, "name" | "alts" | "unit">, not: string[] = [], most = 6): { name: string; kit: Kit | null; yours: boolean }[] {
  const k = known(item.name), out: { name: string; kit: Kit | null; yours: boolean }[] = [], taken = new Set([item.name, ...not].map(plain));
  const add = (name: string, kit: Kit | null, yours: boolean) => { if (!taken.has(plain(name))) { taken.add(plain(name)); out.push({ name, kit, yours }); } };
  for (const a of item.alts || []) add(a.name, known(a.name)?.kit || null, true);
  if (k) {
    const near = (x: Known) => (x.family === k.family ? 4 : 0) + x.main.filter((m) => k.main.includes(m)).length * 2 - x.main.filter((m) => !k.main.includes(m) && !k.also.includes(m)).length * 2 + (x.kit !== k.kit ? 1 : 0) - (x.unit !== k.unit ? 1 : 0) - Math.max(0, twists(x.name) - twists(k.name));
    KNOWN.filter((x) => x !== k && x.unit !== "metres" && x.main.some((m) => k.main.includes(m)) && near(x) >= 3)
      .map((x, i) => ({ x, i, n: near(x) })).sort((a, b) => b.n - a.n || a.i - b.i).forEach(({ x }) => { if (out.length < most) add(x.name, x.kit, false); });
  }
  return out;
}
/** The same sets and reps on a different exercise. */
export function insteadOf(item: PlanItem, name: string): Omit<PlanItem, "id" | "alts"> {
  const own = item.alts?.find((a) => plain(a.name) === plain(name));
  if (own) return own;
  const k = known(name), { id: _id, alts: _alts, note: _note, scheme, ...rest } = item, unit = k?.unit || item.unit, load = k ? k.load : item.load;
  const same = unit === item.unit;
  return { ...rest, ...(same && scheme ? { scheme } : {}), name, unit, load, min: same ? item.min : unit === "seconds" ? 20 : 8, max: same ? item.max : unit === "seconds" ? 45 : 12, inc: load === "none" ? 0 : item.inc || 2.5 };
}

// ---------------- the muscle map ----------------
export type MuscleSets = Record<Muscle, number>;
export const noSets = (): MuscleSets => Object.fromEntries(MUSCLE_IDS.map((m) => [m, 0])) as MuscleSets;
/** Add up which muscles some sets worked: one for each main muscle, half for the ones that help.
    Gives back the names it didn't know, so the screen can say what isn't counted. */
export function countSets(done: { name: string; sets: number }[]): { sets: MuscleSets; by: Record<Muscle, { name: string; sets: number }[]>; unknown: string[] } {
  const sets = noSets(), by = Object.fromEntries(MUSCLE_IDS.map((m) => [m, []])) as unknown as Record<Muscle, { name: string; sets: number }[]>, unknown = new Set<string>();
  for (const d of done) {
    const k = known(d.name);
    if (!k) { unknown.add(d.name); continue; }
    for (const [muscles, share] of [[k.main, 1], [k.also, 0.5]] as const) for (const m of muscles) {
      sets[m] += d.sets * share;
      const have = by[m].find((x) => x.name.toLowerCase() === d.name.toLowerCase());
      if (have) have.sets += d.sets; else by[m].push({ name: d.name, sets: d.sets });
    }
  }
  return { sets, by, unknown: [...unknown] };
}
/** Up to three, the most sets first. */
export const mostWorked = (sets: MuscleSets): Muscle[] => [...MUSCLE_IDS].sort((a, b) => sets[b] - sets[a]).filter((m) => sets[m] >= 1).slice(0, 3);
/** How dark to shade it, 0 to 4. About 10 hard sets a week is plenty for most people. */
export const LEVELS = ["None yet", "A little", "Some", "Good", "Plenty"] as const;
export const levelOf = (sets: number) => (sets <= 0 ? 0 : sets < 4 ? 1 : sets < 8 ? 2 : sets < 12 ? 3 : 4);
export const setsWord = (n: number) => { const r = Math.round(n * 2) / 2; return (r % 1 ? (r < 1 ? "" : Math.floor(r)) + "½" : String(r)) + (r > 0 && r <= 1 ? " set" : " sets"); };
