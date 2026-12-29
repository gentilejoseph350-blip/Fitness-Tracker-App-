/* suggest.ts — the coach's suggestions: what your own figures say might be worth doing, and why.
   Plain rules, no AI, so they cost nothing and work with no signal. Each one says what it goes by,
   stays quiet when there's too little to go on, and can be put away for a week. They're
   suggestions and never medical advice: pain and blood pressure point you to a professional.
   How ready you are today is the coach's call (lib/call.ts), so it isn't repeated here.
   data/suggest.ts gathers the facts. Pure functions. */
import { hoursText } from "./checkins";
import type { Do, StuckLift } from "./review";

/** null = not known, and a suggestion that needs it stays quiet. */
export interface SuggestFacts {
  /** The coach's call for today. */
  call: string | null;
  plan: boolean; /** This week's already been made lighter. */ eased: boolean;
  pressure: { level: "high" | "very_high"; text: string } | null;
  /** Sessions in the last two weeks where you wrote about pain. */
  pain: { times: number; last: string } | null;
  /** Days since your last session, and full weeks of training in a row. */
  gap: number | null; hardWeeks: number;
  sleep: { hours: number; nights: number; usual: number | null } | null;
  /** Your weight, and how many kilos a week it's gone down by over two weeks. */
  kg: number | null; losing: number | null;
  food: { days: number; kcal: number; protein: number } | null;
  targets: { kcal: number; protein: number; steps: number } | null;
  steps: { a: number; days: number } | null;
  stuck: StuckLift | null;
  /** A lift in today's session where every set hit the top of the range last time. */
  ready: { name: string; did: string; next: string } | null;
  /** A big muscle that nothing you've logged in two weeks has worked. */
  quiet: string | null;
  /** Days since your last weigh-in and progress photos, if you do those. */
  weighed: number | null; photos: number | null;
}
/** `act` = what one tap does. `away` = how many days "Not now" hides it for. */
export interface Suggestion { id: string; title: string; why: string; act: { label: string; do: Do } | null; away: number }
type Rule = (f: SuggestFacts) => Omit<Suggestion, "id" | "away"> | null;

const n0 = (x: number) => Math.round(x).toLocaleString("en-GB");
const small = (name: string) => name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
const go = (label: string, href: string) => ({ label, do: { what: "go" as const, href } });
const ask = (label: string, text: string) => go(label, "#/coach/" + encodeURIComponent("say:" + text));
const LIGHTER = { label: "Lighten the next 7 days", do: { what: "lighter_week" as const } };

/** Most important first: your health, then your training, then food and habits. */
const RULES: { id: string; away: number; is: Rule }[] = [];
const rule = (id: string, is: Rule, away = 7) => { RULES.push({ id, away, is }); };

rule("pressure", (f) => f.pressure && (f.pressure.level === "very_high"
  ? { title: "Get your blood pressure checked today", why: "Your readings average " + f.pressure.text + ", which is very high. Sit quietly for 5 minutes and take it again. If it's still 180/120 or more, ring your GP, or 111 if they're closed.", act: go("See my readings", "#/body") }
  : { title: "Show your GP your blood pressure readings", why: "They average " + f.pressure.text + ", and 135/85 or more is high for readings taken at home. It isn't a diagnosis, but it's worth getting checked.", act: go("See my readings", "#/body") }), 2);

rule("pain", (f) => (f.pain && f.pain.times >= 2
  ? { title: "Get that pain looked at", why: "You've written about pain after " + f.pain.times + " sessions in two weeks, most recently " + f.pain.last + ". A physio or your GP can tell you what it is. Until then, leave out whatever brings it on.", act: go("Ask the coach for swaps", "#/coach/pain") } : null));

rule("ease_back", (f) => (f.plan && !f.eased && f.gap != null && f.gap >= 10 && f.gap <= 120
  ? { title: "Ease yourself back in", why: "It's " + f.gap + " days since your last session. You'll have lost very little, and it comes back quicker than it took to build. A lighter week is a good way to start.", act: LIGHTER } : null));

// Faster than about 1% of your weight a week costs muscle.
rule("too_fast", (f) => {
  if (f.losing == null || f.kg == null || f.losing <= f.kg * 0.01) return null;
  const under = f.food && f.targets && f.food.days >= 3 && f.food.kcal < f.targets.kcal - 150;
  return { title: "Slow the weight loss down a little", why: "You've lost about " + Math.round(f.losing * 10) / 10 + " kg a week for two weeks. A bit slower keeps more of your muscle, and it's easier to keep up." + (under ? " You've been eating about " + n0(f.food!.kcal) + " kcal, and your target is " + n0(f.targets!.kcal) + "." : ""), act: go(under ? "See what I could eat" : "Look at my food", "#/food") };
});

rule("deload", (f) => (f.plan && !f.eased && f.hardWeeks >= 6
  ? { title: "Have an easier week", why: "You've trained in full for " + f.hardWeeks + " weeks in a row, which is great going. An easier week lets your body catch up, and people often come back stronger.", act: LIGHTER } : null));

// On a rest or easy day the call has already talked about sleep.
rule("sleep", (f) => {
  const s = f.sleep;
  if (!s || s.nights < 4 || f.call === "rest" || f.call === "easy") return null;
  const less = s.usual != null ? s.usual - s.hours : 0;
  if (!(s.hours < 6.5 || (less >= 0.75 && s.hours < 7))) return null;
  return { title: "Get to bed 30 minutes earlier", why: "You've averaged " + hoursText(s.hours) + " over the last " + s.nights + " nights" + (less >= 0.5 ? ", and your usual is " + hoursText(s.usual!) : "") + ". Short nights leave you hungrier and make sessions feel harder.", act: go("See my sleep", "#/progress") };
});

rule("protein", (f) => (f.food && f.targets && f.food.days >= 3 && f.food.protein < f.targets.protein * 0.8
  ? { title: "Get a bit more protein in", why: "You've averaged " + n0(f.food.protein) + " g a day over " + f.food.days + " logged days, and your target is " + n0(f.targets.protein) + " g. Protein keeps you full and helps you hold on to muscle.", act: go("See what would help", "#/food") } : null));

rule("ready", (f) => (f.ready && f.call === "train"
  ? { title: "Go up on " + small(f.ready.name) + " today", why: "You did " + f.ready.did + " last time, which is the top of your range. Try " + f.ready.next + ". If it's too heavy, drop back down and no harm done.", act: null } : null), 1);

rule("stuck", (f) => {
  const x = f.stuck;
  if (!x || (f.losing || 0) > 0.15) return null;   // while you're losing weight, holding a lift is a good result
  const [min, max] = x.max <= 8 ? [8, 10] : [5, 7];
  return { title: "Try different reps on " + small(x.name), why: "It's been at " + x.at + " for " + x.weeks + " weeks. A different rep range often gets a lift moving again.", act: { label: "Switch to " + min + "–" + max + " reps", do: { what: "reps", session: x.session, item: x.item, min, max } } };
});

rule("quiet", (f) => (f.quiet
  ? { title: "Give your " + f.quiet + " some work", why: "By the app's estimate, nothing you've logged in two weeks has worked your " + f.quiet + ". Two or three sets in your next session would even things out.", act: ask("Ask what to add", "Nothing I've logged in two weeks has worked my " + f.quiet + ". What could I add to my next session?") } : null));

rule("steps", (f) => (f.steps && f.targets?.steps && f.steps.days >= 4 && f.steps.a < f.targets.steps * 0.6
  ? { title: "Fit in a short walk", why: "You've averaged " + n0(f.steps.a) + " steps over the last " + f.steps.days + " days, and your target is " + n0(f.targets.steps) + ". A 15-minute walk adds about 1,500, and after a meal is an easy time for one.", act: null } : null));

rule("weigh", (f) => (f.weighed != null && f.weighed >= 8
  ? { title: "Weigh in when it suits you", why: "It's " + f.weighed + " days since the last one. A few mornings a week shows the real trend, because one number on its own jumps about.", act: go("Weigh in", "#/body") } : null));

rule("photos", (f) => (f.photos != null && f.photos >= 28
  ? { title: "Take some new progress photos", why: "Your last ones were " + Math.round(f.photos / 7) + " weeks ago. They often show changes the scales miss.", act: go("Open my photos", "#/photos") } : null));

/** Everything worth suggesting, most important first. */
export function suggestions(f: SuggestFacts): Suggestion[] {
  return RULES.flatMap(({ id, away, is }) => { const s = is(f); return s ? [{ id, away, ...s }] : []; });
}
