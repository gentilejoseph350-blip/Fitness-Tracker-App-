import { describe, expect, it } from "vitest";
import { digits, spokenFields, spokenHours, spokenNumber, spokenScheme, spokenSet, spokenWeight, tidy } from "../src/lib/spoken";

const kg = { weighted: true, unit: "reps" } as const, body = { weighted: false, unit: "reps" } as const, hold = { weighted: false, unit: "seconds" } as const;

describe("numbers said out loud", () => {
  it.each([["eighty", "80"], ["eighty two and a half", "82.5"], ["eighty two point five", "82.5"], ["a hundred and two point five", "102.5"], ["one hundred and twenty five", "125"], ["one twenty", "120"], ["one twenty five", "125"], ["one oh five", "105"],
    ["two thousand four hundred", "2400"], ["2,400", "2400"], ["ten thousand", "10000"], ["a thousand and fifty", "1050"], ["82½", "82.5"], ["82,5", "82.5"], ["thirty-five", "35"], ["half", "0.5"], ["one and a half", "1.5"], ["1.25", "1.25"], ["zero", "0"], ["seventeen", "17"]])("%s is %s", (said, n) => { expect(spokenNumber(said)).toBe(n); });
  it("says nothing when there's no number", () => { expect(spokenNumber("no idea")).toBeNull(); expect(spokenNumber("")).toBeNull(); });
  it("leaves the other words alone", () => { expect(digits("Eighty kilos for eight, please")).toBe("80 kilos for 8 please"); expect(digits("3x8 @ 80kg")).toBe("3 x 8 80 kg"); });
  it("takes a body weight in kilos, pounds or stones", () => { expect(spokenWeight("eighty two point four")).toBe("82.4"); expect(spokenWeight("fourteen stone six")).toBe("91.6"); expect(spokenWeight("14 stone")).toBe("88.9"); expect(spokenWeight("200 pounds")).toBe("90.7"); });
});

describe("a set, said out loud", () => {
  it.each([["80 kilos for 8", "80", "8"], ["eighty kilos for eight", "80", "8"], ["80 for 8", "80", "8"], ["80 4 8", "80", "8"], ["80kg 8 reps", "80", "8"], ["8 at 80", "80", "8"], ["eight reps at eighty two and a half", "82.5", "8"], ["80 x 8", "80", "8"], ["80 8", "80", "8"], ["set two was 60 for 12", "60", "12"], ["80 kilos 4 8", "80", "8"], ["45 pounds for 10", "20.5", "10"]])("%s", (said, weight, amount) => { expect(spokenSet(said, kg)).toMatchObject({ weight, amount }); });
  it("one number is the weight if it's big, the reps if it's small", () => { expect(spokenSet("80", kg)).toEqual({ weight: "80" }); expect(spokenSet("12", kg)).toEqual({ amount: "12" }); expect(spokenSet("22.5", kg)).toEqual({ weight: "22.5" }); expect(spokenSet("20 kilos", kg)).toEqual({ weight: "20" }); });
  it("several sets at once, and how it felt", () => { expect(spokenSet("three sets of eight at eighty", kg)).toEqual({ sets: 3, amount: "8", weight: "80" }); expect(spokenSet("80 for 8, that was a grind", kg)).toEqual({ weight: "80", amount: "8", effort: "grind" }); expect(spokenSet("same again, easy", kg)).toEqual({ same: true, effort: "easy" }); });
  it("with no weight", () => { expect(spokenSet("12", body)).toEqual({ amount: "12" }); expect(spokenSet("twelve reps", body)).toEqual({ amount: "12" }); expect(spokenSet("3 by 10", body)).toEqual({ sets: 3, amount: "10" }); });
  it("holds and distances", () => { expect(spokenSet("45 seconds", hold)).toEqual({ amount: "45" }); expect(spokenSet("a minute", hold)).toEqual({ amount: "60" }); expect(spokenSet("one minute 30", hold)).toEqual({ amount: "90" }); expect(spokenSet("40 metres", { weighted: true, unit: "metres" })).toEqual({ amount: "40" }); });
  it("doesn't make anything up", () => { expect(spokenSet("my knee hurts", kg)).toBeNull(); expect(spokenSet("", kg)).toBeNull(); });
});

describe("a form, said out loud", () => {
  const food = [{ key: "kcal", words: /\b(k?cals?|calories|kcals?)\b/ }, { key: "protein", words: /\bprotein\b/ }, { key: "carbs", words: /\bcarbs?|carbohydrates?\b/ }, { key: "fat", words: /\bfat\b/ }];
  it("numbers before their names, or after", () => {
    expect(spokenFields("450 calories, 30 grams of protein and 12 of fat", food)).toEqual({ kcal: "450", protein: "30", fat: "12" });
    expect(spokenFields("calories four hundred and fifty, protein thirty, carbs 40", food)).toEqual({ kcal: "450", protein: "30", carbs: "40" });
    expect(spokenFields("protein 30, 450 calories", food)).toEqual({ protein: "30", kcal: "450" });
  });
  it("no names: in the order they were said", () => { expect(spokenFields("120 over 80", [{ key: "top", words: /\btop\b/ }, { key: "bottom", words: /\bbottom\b/ }, { key: "pulse", words: /\bpulse\b/ }])).toEqual({ top: "120", bottom: "80" }); expect(spokenFields("450", food)).toEqual({ kcal: "450" }); });
  it("minutes and seconds", () => { const row = [{ key: "metres", words: /\bmet(re|er)s?\b/ }, { key: "seconds", words: /\btime\b/, time: true }]; expect(spokenFields("2000 metres in 7 minutes 42", row)).toEqual({ metres: "2000", seconds: "7:42" }); expect(spokenFields("two thousand metres, eight minutes", row)).toEqual({ metres: "2000", seconds: "8:00" }); });
  it("nothing said is nothing filled in", () => { expect(spokenFields("no idea", food)).toEqual({}); });
});

it("sets and reps, and sleep", () => {
  expect(spokenScheme("3 sets of 8 to 12")).toEqual({ sets: "3", min: "8", max: "12" }); expect(spokenScheme("four by six")).toEqual({ sets: "4", min: "6", max: "6" }); expect(spokenScheme("eight to twelve")).toEqual({ min: "8", max: "12" }); expect(spokenScheme("three, eight, ten")).toEqual({ sets: "3", min: "8", max: "10" }); expect(spokenScheme("dunno")).toEqual({});
  expect(spokenHours("seven and a half hours")).toBe("7.5"); expect(spokenHours("7 hours 20 minutes")).toBe("7.33"); expect(spokenHours("eight")).toBe("8");
  expect(spokenFields("45 minutes, twice a week", [{ key: "mins", words: /\bminutes?\b/ }, { key: "often", words: /\btimes?\b/ }])).toEqual({ mins: "45", often: "2" });
  expect(spokenFields("2,400 calories, 160 protein, 10,000 steps, 5 sessions, minimum 3", [{ key: "kcal", words: /\bcalories\b/ }, { key: "protein", words: /\bprotein\b/ }, { key: "steps", words: /\bsteps\b/ }, { key: "target", words: /\bsessions?\b/ }, { key: "floor", words: /\bminimum\b/ }])).toEqual({ kcal: "2400", protein: "160", steps: "10000", target: "5", floor: "3" });
});
it("tidies what goes in a box", () => { expect(tidy("chicken wrap.")).toBe("Chicken wrap"); expect(tidy("knee felt fine.", true)).toBe("Knee felt fine."); });
