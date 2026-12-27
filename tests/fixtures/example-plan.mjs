/* A made-up plan for tests. The real plan is private and is never kept in this repo. */
const add = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const ex = (id, name, sets, min, max, more = {}) => ({ id, name, sets, min, max, unit: "reps", load: "kg", inc: 2.5, ...more });

export function examplePlan(startsOn) {
  return {
    id: "aaaaaaaa-0000-4000-8000-000000000001", name: "Example plan", startsOn, endsOn: add(startsOn, 90), goal: "Get stronger.",
    phases: [
      { id: "one", name: "Phase one", from: startsOn, to: add(startsOn, 27), kcal: 2400, protein: 150, steps: 9000, target: 10, floor: 6, aim: "Build the habit" },
      { id: "short", name: "Short week", from: add(startsOn, 28), to: add(startsOn, 34), kcal: 2600, protein: 150, steps: 8000, target: 8, floor: 4, aim: "Tick over" },
      { id: "two", name: "Phase two", from: add(startsOn, 35), to: add(startsOn, 90), kcal: 2300, protein: 160, steps: 10000, target: 12, floor: 8, aim: "Push on" },
    ],
    sessions: [
      { key: "legs-a", name: "Legs A", type: "weights", minutes: 60, perBlock: 2, legs: true, items: [
        ex("squat", "Back squat", 3, 5, 8, { inc: 5, alts: [ex("", "Leg press", 3, 8, 12, { inc: 5 })].map(({ id, ...a }) => a) }),
        ex("plank", "Plank", 2, 30, 60, { unit: "seconds", load: "none", inc: 0 }),
      ] },
      { key: "push", name: "Push", type: "weights", minutes: 50, perBlock: 2, items: [
        ex("bench", "Bench press", 3, 6, 8), ex("dips", "Dips", 3, 6, 10, { load: "added" }), ex("raise", "Lateral raise", 2, 12, 15, { load: "per_hand" }),
      ] },
      { key: "class", name: "Fitness class", type: "class", minutes: 45, perBlock: 4, days: [1, 2, 3, 4], items: [] },
      { key: "swim", name: "Swim", type: "swim", minutes: 30, perBlock: 2, items: [], stages: [
        { from: 1, to: 6, name: "Floating", moveOn: "Float for 10 seconds", items: [ex("float", "Front float", 4, 10, 10, { unit: "seconds", load: "none", inc: 0 })] },
        { from: 7, to: 13, name: "Lengths", items: [ex("lengths", "Front crawl", 4, 1, 1, { unit: "lengths", load: "none", inc: 0 })] },
      ] },
      { key: "walk", name: "Long walk", type: "cardio", minutes: 60, perBlock: 0, items: [] },
    ],
    checkins: [{ date: add(startsOn, 14), items: ["InBody at the gym", "2 km row", "Swim test", "Blood pressure"] }, { date: add(startsOn, 28), items: ["Weigh in", "Photo"] }], rules: ["Sleep first."],
  };
}
export const planFile = (startsOn) => JSON.stringify({ app: "fat2fit", kind: "plan", format: 1, plan: examplePlan(startsOn) });
