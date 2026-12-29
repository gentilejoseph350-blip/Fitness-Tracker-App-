/* why.ts — one short line a day that teaches you something about your plan, your food or your
   recovery. Lines worked out from your own figures (data/why.ts) come first in each topic. These
   are the general ones: widely agreed, nothing fringe, and nothing that needs you to buy anything.
   Where there's a number it's UK advice (NHS) or simple arithmetic. Pure functions. */
import { daysBetween } from "./dates";

export type Topic = "plan" | "food" | "recovery" | "training" | "weight";
export interface Why { topic: Topic; text: string }
/** What applies to you, so a line about swimming only turns up if you swim. */
export interface WhyFacts { losing: boolean; lifts: boolean; swims: boolean; watch: boolean; pressure: boolean; drinks: boolean }

const LINES: (Why & { when?: (f: WhyFacts) => boolean })[] = [
  { topic: "plan", text: "Doing your minimum in a bad week keeps the habit going, and that matters more than any one session." },
  { topic: "plan", text: "An easier week now and then is part of getting fitter. It gives your body time to catch up with the work you've put in." },
  { topic: "plan", text: "Small steps add up. Adding 2.5 kg to a lift once a month is 30 kg in a year.", when: (f) => f.lifts },
  { topic: "plan", text: "The best plan is the one you'll still be doing in six months. If a session keeps getting skipped, change it." },
  { topic: "plan", text: "The big lifts come first in a session because that's when you're freshest.", when: (f) => f.lifts },

  { topic: "training", text: "Muscle grows between sessions, not during them. That's why the same muscles get a day or two off before they come round again." },
  { topic: "training", text: "You don't have to go until you can't move the bar. Stopping with one or two reps left works about as well, and leaves more for the next set.", when: (f) => f.lifts },
  { topic: "training", text: "Lowering the weight under control counts as much as lifting it. If you drop it, you miss half the rep.", when: (f) => f.lifts },
  { topic: "training", text: "Around 10 sets a week for each muscle is a good aim. Spread over two days, each set is better quality.", when: (f) => f.lifts },
  { topic: "training", text: "You get stronger fast at first because your nerves learn the lift before the muscle grows. It's real progress all the same.", when: (f) => f.lifts },
  { topic: "training", text: "After a break, strength comes back much faster than it took to build." },
  { topic: "training", text: "Being sore doesn't mean it was a good session, and not being sore doesn't mean it was a bad one. It's mostly from doing something new." },
  { topic: "training", text: "Resting two minutes or more between heavy sets lets you lift more in total than rushing does.", when: (f) => f.lifts },
  { topic: "training", text: "A light set or two first makes the heavy ones feel easier, and helps you do them well.", when: (f) => f.lifts },
  { topic: "training", text: "Easy cardio, where you can still talk, builds the fitness that makes the hard sessions feel easier." },
  { topic: "training", text: "In water most of your weight is held up for you, so swimming is kind to knees, hips and ankles.", when: (f) => f.swims },
  { topic: "training", text: "In the water, slow and relaxed beats fast. Most of the effort goes into pushing water out of the way.", when: (f) => f.swims },

  { topic: "food", text: "Protein keeps you fuller than the same calories from sugar or fat. It's a good thing to build a meal around." },
  { topic: "food", text: "One day over your target doesn't undo a week. 500 calories over on one day is about 70 a day across the week." },
  { topic: "food", text: "Fibre fills you up and slows digestion. The advice is 30 g a day, and most adults in the UK get about 20." },
  { topic: "food", text: "Oil, nuts and cereal are the easiest foods to guess low. Weighing them for a week trains your eye." },
  { topic: "food", text: "A piece of cooked chicken about the size of your palm has 25 to 30 g of protein." },
  { topic: "food", text: "Carbs don't make you gain fat on their own. Eating more than you use, week after week, does." },
  { topic: "food", text: "Vegetables fill the plate for very little. A whole 240 g bag of spinach is about 60 calories." },
  { topic: "food", text: "A gap you can live with beats a big one you can't. Eating too little makes it harder to sleep, train and keep going.", when: (f) => f.losing },
  { topic: "food", text: "Drinks count too. A pint of 5% beer is around 240 calories, and a medium glass of wine around 130.", when: (f) => f.drinks },

  { topic: "recovery", text: "Your muscles do a lot of their repair while you sleep. Most adults need 7 to 9 hours." },
  { topic: "recovery", text: "A short night makes you hungrier the next day, mostly for sweet and fatty food. It isn't a lack of willpower." },
  { topic: "recovery", text: "Going to bed and getting up at about the same time, weekends too, helps more than one long lie-in." },
  { topic: "recovery", text: "About half the caffeine from a 3 pm coffee is still in you at 8 pm." },
  { topic: "recovery", text: "A drink can help you drop off, but you'll sleep worse in the second half of the night.", when: (f) => f.drinks },
  { topic: "recovery", text: "A gentle walk on a rest day helps with stiffness more than a day on the sofa." },
  { topic: "recovery", text: "A resting heart rate a few beats up on your usual can mean you're tired, stressed or getting ill. One day on its own says very little.", when: (f) => f.watch },
  { topic: "recovery", text: "Heart rate variability is only worth comparing with your own usual. Someone else's number tells you nothing.", when: (f) => f.watch },
  { topic: "recovery", text: "Sit quietly for five minutes before you take your blood pressure. Rushing in from the stairs can push it well up.", when: (f) => f.pressure },

  { topic: "weight", text: "Your weight can move a kilo or two in a day from water, salt and the food inside you. That's why the app goes by a 7-day average." },
  { topic: "weight", text: "If the scales go up the day after a hard session, it's mostly water your muscles hold on to while they repair. It isn't fat." },
  { topic: "weight", text: "Muscle takes up less room than the same weight of fat, so photos and clothes can change when the scales don't." },
  { topic: "weight", text: "About half a kilo a week is a good pace: quick enough to see, slow enough to keep your muscle.", when: (f) => f.losing },
  { topic: "weight", text: "Losing even 5% of your weight can lower your blood pressure and your risk of type 2 diabetes.", when: (f) => f.losing },
  { topic: "weight", text: "Lifting while you lose weight tells your body to keep its muscle, so more of what goes is fat.", when: (f) => f.losing && f.lifts },
];
/** The topics take turns: your plan, food and recovery twice as often as the rest. */
const ROUND: Topic[] = ["plan", "food", "recovery", "training", "plan", "food", "recovery", "weight"];

/** The line for a day: the same one all day, a new one tomorrow, and none again for a couple of
    weeks. `own` are the ones made from your figures: they get every other turn. */
export function whyFor(day: string, f: WhyFacts, own: Why[] = []): Why {
  const n = Math.max(0, daysBetween("2026-01-01", day)), topic = ROUND[n % ROUND.length], is = (t: Topic) => t === topic;
  const mine = own.filter((x) => is(x.topic)), all = LINES.filter((x) => is(x.topic) && (!x.when || x.when(f)));
  const turn = Math.floor(n / ROUND.length) * ROUND.filter(is).length + ROUND.slice(0, n % ROUND.length).filter(is).length;   // how many this topic has had
  const one = turn % 2 ? mine[(turn >> 1) % Math.max(2, mine.length)] : null;
  // Starting one further on each time round, so a line that lost its turn to yours gets the next.
  return { topic, text: (one || all[(turn + Math.floor(turn / all.length)) % all.length]).text };
}
export const EVERY_LINE: readonly Why[] = LINES;
