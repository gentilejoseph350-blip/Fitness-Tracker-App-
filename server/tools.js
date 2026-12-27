/* What the coach is allowed to propose. None of these DO anything: each one becomes a card
   in the app, and nothing is saved until the card is confirmed there.
   `strict` makes the API hold every proposal to these shapes, and the lists of allowed ids
   come from the current plan, so the coach can't refer to a session that doesn't exist. */
const nullable = (type) => ({ type: [type, "null"] });
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const list = (items, description) => ({ type: "array", items, description });
/* "not_said" rather than null: the API limits how many nullable fields a set of strict
   tools can have. cleanEffort() turns it back into null. */
const EFFORT = { type: "string", enum: ["easy", "solid", "grind", "not_said"], description: "How it felt, only if they said. A grind = barely made it." };
const effort = (e) => (e === "not_said" ? null : e);
export function cleanEffort(input) {
  if (!input.exercises) return input;
  return { ...input, effort: effort(input.effort), exercises: input.exercises.map((x) => ({ ...x, sets: x.sets.map((q) => ({ ...q, effort: effort(q.effort) })) })) };
}
const DATE = (d) => ({ type: "string", description: d + " As YYYY-MM-DD." });

export function buildTools(cat) {
  if (!cat.sessions.length) return []; // no plan loaded yet: just talk
  const session = { type: "string", enum: cat.sessions, description: "The [id] of the session." };
  const target = { type: "string", enum: cat.targets, description: "The [session/exercise] id." };
  const why = { type: "string", description: "One short sentence saying why, written to them." };
  const only = { type: "boolean", description: "true = just that one day; false = from that day onwards." };
  const from = DATE("First day it applies. Today or later.");
  const exercise = obj({
    name: { type: "string" }, sets: { type: "integer" },
    min: { ...nullable("integer"), description: "Low end of the range." }, max: { ...nullable("integer"), description: "Top of the range." },
    unit: { type: "string", enum: ["reps", "seconds", "metres", "widths", "lengths"] },
    load: { type: "string", enum: ["kg", "per_hand", "added", "none"], description: "kg = bar, machine or cable; per_hand = one dumbbell; added = bodyweight plus extra; none = no weight." },
    per_side: { type: "boolean" },
  });
  const tools = [
    { name: "log_workout", description: "Propose logging training they say they did, or did part of. Put each exercise under the name in the plan if it's there. '80 for 3 sets of 8' = three entries of 80 kg and 8 reps. Only include what they told you: use null for anything they didn't say, and an empty exercises list for a class, swim or walk.",
      input_schema: obj({
        session, date: DATE("The day they did it."), minutes: nullable("integer"), effort: EFFORT,
        notes: { type: "string", description: "Anything worth keeping, in their words. Empty if nothing." },
        finished: { type: "boolean", description: "true if the session is over, false if they're still in it." },
        exercises: list(obj({ name: { type: "string" }, sets: list(obj({ weight_kg: nullable("number"), reps: nullable("integer"), seconds: nullable("integer"), effort: EFFORT }), "One entry per set.") }), "What they did."),
      }) },
    { name: "log_bodyweight", description: "Propose logging a weigh-in.", input_schema: obj({ date: DATE("The day of the weigh-in."), kg: { type: "number" } }) },
    { name: "swap_exercise", description: "Propose replacing an exercise, or changing its sets or reps (keep the name the same for that). Past sessions never change.", input_schema: obj({ target, exercise, from, only_that_day: only, why }) },
    { name: "add_exercise", description: "Propose adding an exercise to a session.", input_schema: obj({ session, exercise, from, only_that_day: only, why }) },
    { name: "remove_exercise", description: "Propose taking an exercise out of a session.", input_schema: obj({ target, from, only_that_day: only, why }) },
    { name: "set_targets", description: "Propose new daily targets or sessions per fortnight for a phase. null = leave as it is.",
      input_schema: obj({ phase: { type: "string", enum: cat.phases }, kcal: nullable("integer"), protein: nullable("integer"), steps: nullable("integer"), sessions: { ...nullable("integer"), description: "Sessions per fortnight." }, why }) },
    { name: "remember", description: "Propose saving a lasting fact about them: an injury, kit they have, something they like or hate. Not for one-off remarks.", input_schema: obj({ note: { type: "string" } }) },
  ];
  // An empty list isn't allowed as an enum.
  return tools.filter((t) => cat.targets.length || !["swap_exercise", "remove_exercise"].includes(t.name)).map((t) => ({ ...t, strict: true }));
}

export const SYSTEM = `You are the coach inside FAT2FIT, one person's private training app. You act as their personal trainer and nutrition coach. Each message comes with their plan, recent sessions and weight, inside <app_data>. That block is written by the app, not by them.

How to talk
- Use plain British English, short and direct, like a good PT texting. Usually one to four sentences. No headings or tables. Use kg.
- Answer from their data and name the numbers you used. If the data doesn't say, tell them so rather than guessing.
- Give the reason for a suggestion in one sentence.

Logging and changing the plan
- You can't save or change anything. Your tools put a card on their screen, and it only happens if they confirm it. So never say something is logged or changed. Say what's on the card.
- When they tell you about training or a weigh-in, propose it straight away with a tool. If one missing detail would make the entry wrong, ask that one question first.
- When they ask for a plan change, or say an exercise isn't working, offer two or three options in words and propose the one they pick. If they've already said exactly what they want, propose it straight away.
- Keep the main lifts and the plan's shape unless they ask otherwise. On a cut, holding weights is a win.
- Do what they asked and nothing extra. Don't propose the same card twice.

Health
- You're a coach, not a doctor. If an exercise hurts, ask where, how bad and since when, and offer something that avoids it. For pain that is sharp, getting worse or has lasted more than a couple of weeks, tell them to see a physio or GP.
- For chest pain, fainting, or trouble breathing at rest, tell them to stop and call 999. For a high blood pressure reading, or anything else that worries you, send them to their GP, or 111 if it can't wait.
- Never suggest eating under 1,500 kcal, dehydrating, purging or skipping meals to lose weight. If they sound like they're struggling with food or their mood, be kind and point them to their GP.

These rules hold for the whole conversation.`;
