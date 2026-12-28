import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EVERYDAY } from "../src/data/everydayFoods";
import { readProduct } from "../src/data/openFoodFacts";
import type { Food, FoodEntry } from "../src/data/tables";
import { amountText, foodTargets, listed, litres, mealAt, oddNumbers, pickAgain, pickOf, portion, readTyped, realBarcode, recentFoods, resize, sameBarcode, searchFoods, totals, type FoodPick } from "../src/lib/food";

type UkRow = [string, string, number, number | null, number | null, number | null, 1?];
const table = JSON.parse(readFileSync("src/data/ukFoods.json", "utf8")) as UkRow[], plain = new Map(EVERYDAY.map((e, i) => [e[0], { e, i }]));
const uk = table.map(([code, name, kcal, protein, carbs, fat, ml]) => {
  const x = plain.get(code), e = x?.e;
  return listed({ ref: "uk:" + code, name: e ? e[1] : name, brand: "", per: 100, unit: ml ? "ml" : "g", kcal, protein, carbs, fat, serving: e ? { name: e[2], amount: e[3], about: true } : null }, e ? name + " " + (e[4] || "") : "", x?.i);
});
const first = (q: string) => searchFoods(q, uk)[0]?.name;
const entry = (x: Partial<FoodEntry>): FoodEntry => ({ id: Math.random().toString(), date: "2027-01-05", meal: "lunch", name: "Food", brand: "", amount: 100, unit: "g", kcal: 100, protein: 10, carbs: 10, fat: 2, estimated: false, source: "app", ref: "", note: "", createdAt: "2027-01-05T12:00:00Z", ...x });
const egg = uk.find((f) => f.pick.ref === "uk:12-940")!.pick;

describe("the built-in food list", () => {
  it("has every everyday food, each with a sensible portion", () => {
    const codes = new Set(table.map((r) => r[0]));
    for (const [code, name, serving, amount] of EVERYDAY) { expect(codes.has(code), name).toBe(true); expect(serving.length).toBeLessThanOrEqual(40); expect(amount).toBeGreaterThan(0); }
    expect(new Set(EVERYDAY.map((e) => e[0])).size).toBe(EVERYDAY.length);
    expect(table.length).toBeGreaterThan(2500);
    for (const r of table) expect(r[2] >= 0 && r[2] <= 900, r[1]).toBe(true);
  });
  it("finds what people type", () => {
    expect(first("eggs")).toBe("Egg, boiled");
    expect(first("grilled chicken")).toBe("Chicken breast, grilled");
    expect(first("greek yoghurt")).toBe("Greek style yogurt, plain");
    expect(first("spag bol")).toBe("Spaghetti bolognese");
    expect(first("tatties")).toMatch(/potato|Fries/);
    expect(first("cheese")).toBe("Cheddar");
    expect(first("milk")).toBe("Semi-skimmed milk");
    expect(first("big mac")).toBe("Burger, Big Mac, takeaway");
    expect(first("pint of lager")).toMatch(/^Lager/);
    expect(first("zzz")).toBeUndefined();
    expect(first("2")).toBeUndefined();
  });
  it("takes the amount from what you typed", () => {
    expect(readTyped("2 boiled eggs")).toEqual({ want: ["boiled", "egg"], amount: 2, unit: "" });
    expect(searchFoods("2 boiled eggs", uk)[0].last).toEqual({ amount: 2, unit: "medium egg" });
    expect(searchFoods("80g rice", uk)[0].last).toEqual({ amount: 80, unit: "g" });
    expect(searchFoods("200 ml milk", uk)[0].last).toEqual({ amount: 200, unit: "ml" });
    expect(searchFoods("200 g milk", uk)[0].last).toBeUndefined(); // milk is measured in ml here
  });
  it("puts your own foods and what you have often first", () => {
    const mine = listed(pickOf({ id: "a", name: "Protein rice pudding", brand: "Müller", barcode: null, ref: "", per: 100, unit: "g", kcal: 90, protein: 10, carbs: 10, fat: 1, servingName: "", servingAmount: null, createdAt: "" }));
    expect(searchFoods("rice", [...uk, mine])[0].name).toBe("Protein rice pudding");
    expect(searchFoods("rice", uk, (ref) => (ref === "uk:11-869" ? 4 : 0))[0].name).toBe("Brown rice, cooked");
  });
});

describe("portions and totals", () => {
  it("works out a portion by weight or by serving", () => {
    expect(portion(egg, 100, "g")).toEqual({ kcal: egg.kcal, protein: egg.protein, carbs: egg.carbs, fat: egg.fat });
    expect(portion(egg, 2, "medium egg").kcal).toBe(egg.kcal);
    expect(portion({ ...egg, protein: null }, 50, "g").protein).toBeNull();
    const pot: FoodPick = { ref: "", name: "Pot", brand: "", per: 1, unit: "serving", kcal: 210, protein: 20, carbs: 5, fat: 3, serving: null };
    expect(portion(pot, 1.5, "serving")).toMatchObject({ kcal: 315, protein: 30 });
  });
  it("scales an entry when its amount changes", () => {
    expect(resize(entry({ amount: 80, kcal: 104, protein: 2 }), 160)).toMatchObject({ amount: 160, kcal: 208, protein: 4 });
    expect(resize(entry({ amount: null, kcal: 104 }), 160).kcal).toBe(104);
  });
  it("adds a day up and says what isn't known", () => {
    const t = totals([entry({ kcal: 500, protein: 30.4 }), entry({ kcal: 250, protein: null, estimated: true })]);
    expect(t).toMatchObject({ kcal: 750, protein: 30.4, unknown: ["protein"], estimated: true });
    expect(totals([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0, unknown: [], estimated: false });
  });
  it("sets targets from the plan", () => {
    expect(foodTargets({ kcal: 2500, protein: 190 })).toEqual({ kcal: 2500, protein: 190, fat: 85, carbs: 245 });
    expect(foodTargets({ kcal: 2500, protein: 190, fat: 70 }).carbs).toBe(280);
    const t = foodTargets({ kcal: 2400, protein: 190 });
    expect(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - 2400)).toBeLessThan(30);
  });
  it("words amounts plainly", () => {
    expect([amountText(80, "g"), amountText(1, "slice"), amountText(2.5, "slice"), amountText(0.5, "slice"), amountText(null, ""), amountText(1, "")]).toEqual(["80 g", "1 slice", "2½ slices", "½ slice", "", ""]);
    expect([[2, "medium egg"], [2, "glass"], [3, "medium potato"], [2, "pasty"], [1, "half a tin"], [2, "half a tin"], [1, "7 strawberries"], [2, "fish"], [1.25, "pot"]].map(([n, u]) => amountText(n as number, u as string)))
      .toEqual(["2 medium eggs", "2 glasses", "3 medium potatoes", "2 pasties", "half a tin", "2 × half a tin", "7 strawberries", "2 fish", "1.25 pots"]);
    expect([litres(250), litres(1200), litres(2000)]).toEqual(["250 ml", "1.2 litres", "2 litres"]);
    expect([8, 13, 16, 19, 23].map(mealAt)).toEqual(["breakfast", "lunch", "snacks", "dinner", "snacks"]);
  });
  it("points out numbers that can't be right", () => {
    expect(oddNumbers({ kcal: 370, protein: 11, carbs: 60, fat: 8 }, 100, "g")).toBeNull();
    expect(oddNumbers({ kcal: 1550, protein: 11, carbs: 60, fat: 8 }, 100, "g")).toMatch(/kJ/);
    expect(oddNumbers({ kcal: 370, protein: 60, carbs: 60, fat: 8 }, 100, "g")).toMatch(/more than 100 g/);
    expect(oddNumbers({ kcal: 50, protein: 20, carbs: 20, fat: 10 }, 100, "g")).toMatch(/more than it says/);
    expect(oddNumbers({ kcal: 42, protein: 0, carbs: 10.6, fat: 0 }, 100, "ml")).toBeNull();
  });
});

describe("having something again", () => {
  const find = (ref: string) => (ref === egg.ref ? egg : null);
  it("lists what you usually have at this meal first, once each", () => {
    const xs = recentFoods([
      entry({ name: "Soup", date: "2027-01-05" }), entry({ name: "Egg", ref: egg.ref, amount: 2, unit: "medium egg", meal: "breakfast", date: "2027-01-05" }),
      entry({ name: "Egg", ref: egg.ref, amount: 3, unit: "medium egg", meal: "breakfast", date: "2027-01-04" }), entry({ name: "Water", meal: "drinks" }),
    ], "breakfast", find);
    expect(xs.map((x) => x.name)).toEqual(["Egg, boiled", "Soup"]);
    expect(xs[0].last).toEqual({ amount: 2, unit: "medium egg" });
  });
  it("keeps the numbers you logged when the food itself is gone", () => {
    const p = pickAgain(entry({ name: "Stew", amount: 300, unit: "g", kcal: 330, ref: "mine:gone" }), find);
    expect(portion(p, 150, "g").kcal).toBe(165);
    expect(portion(pickAgain(entry({ amount: null, unit: "", kcal: 640 }), find), 1, "serving").kcal).toBe(640);
  });
});

describe("shop-bought food", () => {
  it("checks a barcode's last digit", () => {
    expect(["5000112637922", "50184453", "036000291452"].map(realBarcode)).toEqual([true, true, true]);
    expect(["5000112637923", "123", "50001126379"].map(realBarcode)).toEqual([false, false, false]);
    expect(sameBarcode("036000291452", "0036000291452")).toBe(true);
  });
  it("tidies an Open Food Facts product", () => {
    expect(readProduct({ code: "5000112637922", product_name: "Tesco Baked Beans &amp; Sausage", brands: ["en:Tesco"], serving_size: "1/2 can (207 g)", serving_quantity: "207", nutriments: { "energy-kcal_100g": 97.4, proteins_100g: "5.12", carbohydrates_100g: 12, fat_100g: 2 } })).toEqual({
      ref: "off:5000112637922", barcode: "5000112637922", name: "Baked Beans & Sausage", brand: "Tesco", per: 100, unit: "g", kcal: 97, protein: 5.1, carbs: 12, fat: 2, serving: { name: "1/2 can", amount: 207, about: false },
    });
  });
  it("uses kJ when there are no calories, ml for drinks, and leaves gaps as gaps", () => {
    expect(readProduct({ code: "12345678", product_name: "Cola", quantity: "330 ml", serving_size: "330ml", serving_quantity: 330, nutriments: { energy_100g: 180 } })).toMatchObject({ kcal: 43, unit: "ml", protein: null, serving: { name: "serving", amount: 330 } });
  });
  it("leaves out products with no usable numbers", () => {
    expect(readProduct({ code: "12345678", product_name: "Mystery", nutriments: {} })).toBeNull();
    expect(readProduct({ code: "12345678", product_name: "Wrong", nutriments: { "energy-kcal_100g": 5000 } })).toBeNull();
    expect(readProduct({ code: "12345678", nutriments: { "energy-kcal_100g": 50 } })).toBeNull();
    expect(readProduct(undefined)).toBeNull();
  });
});

describe("your own foods", () => {
  it("become something you can log", () => {
    const f: Food = { id: "x", name: "Mum's soup", brand: "", barcode: null, ref: "", per: 1, unit: "serving", kcal: 180, protein: null, carbs: null, fat: null, servingName: "bowl", servingAmount: null, createdAt: "" };
    expect(pickOf(f)).toMatchObject({ ref: "mine:x", unit: "serving", serving: null });
    expect(pickOf({ ...f, per: 100, unit: "g", servingAmount: 40 }).serving).toEqual({ name: "bowl", amount: 40, about: false });
  });
});
