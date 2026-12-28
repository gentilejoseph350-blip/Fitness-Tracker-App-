import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cellNumber, readCsv, readDates } from "../src/lib/csv";
import { fixedId, likelyUnit, readMfp, readSheet, toKg } from "../src/lib/myfitnesspal";
import { readZip, writeZip } from "../src/lib/zip";

const FOOD = 'Date,Meal,Calories,Fat (g),Saturated Fat,Cholesterol,Sodium (mg),Carbohydrates (g),Fiber,Sugar,Protein (g),Note\n2026-12-01,Breakfast,420.5,12.3,3,0,200,50,6,8,28,""\n2026-12-01,Snacks,"1,200",1,0,0,0,20,1,18,2,"crisps, ""loads"""\n2026-12-01,Second Breakfast,100,1,0,0,0,20,1,18,2,\n2026-12-02,Lunch,0,0,0,0,0,0,0,0,0,\nTotal,,5,,,,,,,,,';

describe("spreadsheets", () => {
  it("reads quotes, commas and Windows line ends", () => {
    expect(readCsv('\uFEFFa,"b, c","d ""e"""\r\n1,2,3\r\n\r\n')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
    expect(readCsv("a;b\n1,5;2")).toEqual([["a", "b"], ["1,5", "2"]]);
    expect([cellNumber("1,234.5"), cellNumber("12,5"), cellNumber(""), cellNumber("--"), cellNumber("85 kg")]).toEqual([1234.5, 12.5, null, null, 85]);
  });
  it("reads dates day first, unless they can't be", () => {
    expect(readDates(["2027-01-05", "05/01/2027", "5.1.27", "rubbish"])).toEqual(["2027-01-05", "2027-01-05", "2027-01-05", null]);
    expect(readDates(["01/05/2027", "01/31/2027"])).toEqual(["2027-01-05", "2027-01-31"]);
    expect(readDates(["31/02/2027"])).toEqual([null]);
  });
});

describe("a MyFitnessPal export", () => {
  it("brings in each meal's totals, and counts what it can't read", () => {
    const r = readSheet(FOOD);
    expect(r.meals).toEqual([
      { date: "2026-12-01", meal: "breakfast", kcal: 421, protein: 28, carbs: 50, fat: 12.3 },
      { date: "2026-12-01", meal: "snacks", kcal: 1300, protein: 4, carbs: 40, fat: 2 },
    ]);
    expect(r.skipped).toBe(1);
  });
  it("brings in weights, and ignores the exercise file", () => {
    expect(readSheet("Date,Weight\n2026-12-01,216.4\n2026-12-08,215.2").weights).toEqual([{ date: "2026-12-01", weight: 216.4 }, { date: "2026-12-08", weight: 215.2 }]);
    expect(readSheet("Date,Exercise,Type,Exercise Calories\n2026-12-01,Running,Cardio,300")).toEqual({ meals: [], weights: [], skipped: 0 });
  });
  it("tells kg from pounds", () => {
    const lb = [{ weight: 216 }, { weight: 215 }];
    expect([likelyUnit(lb, 98), likelyUnit([{ weight: 98 }], 97), likelyUnit(lb, null), likelyUnit([{ weight: 98 }], null)]).toEqual(["lb", "kg", "lb", "kg"]);
    expect(toKg(216, "lb")).toBe(97.98);
  });
  it("gives the same meal the same id every time", async () => {
    const id = await fixedId("mfp", "user", "2026-12-01", "lunch");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await fixedId("mfp", "user", "2026-12-01", "lunch")).toBe(id);
    expect(await fixedId("mfp", "user", "2026-12-01", "dinner")).not.toBe(id);
  });
  it("opens the zip, and says so when a file has nothing in it", async () => {
    const r = await readMfp(new File([await writeZip([{ name: "Nutrition-Summary.csv", data: new Blob([FOOD]) }, { name: "Measurement-Summary.csv", data: new Blob(["Date,Weight\n2026-12-01,98"]) }])], "File-Export.zip"));
    expect([r.meals.length, r.weights.length]).toEqual([2, 1]);
    await expect(readMfp(new File(["hello"], "x.csv"))).rejects.toThrow(/no food or weight/);
  });
});

describe("zip files", () => {
  it("come back exactly as they went in", async () => {
    const photo = new Uint8Array(5000).map((_, i) => (i * 7) & 255);
    const zip = await writeZip([{ name: "data.json", data: new Blob(["{}"]) }, { name: "photos/é.jpg", data: new Blob([photo]) }]);
    const back = await readZip(zip);
    expect(back.map((e) => e.name)).toEqual(["data.json", "photos/é.jpg"]);
    expect(await back[0].text()).toBe("{}");
    expect(new Uint8Array(await (await back[1].blob()).arrayBuffer())).toEqual(photo);
  });
  it("opens squeezed files, as made by other programs", async () => {
    const text = "Date,Weight\n" + "2026-12-01,98\n".repeat(200), plain = await writeZip([{ name: "a.csv", data: new Blob([text]) }]);
    // Rebuild it with the contents squeezed: same layout, method 8, smaller packed size.
    const all = new Uint8Array(await plain.arrayBuffer()), packed = deflateRawSync(Buffer.from(text)), head = all.slice(0, 35), rest = all.slice(35 + text.length);
    const h = new DataView(head.buffer), r = new DataView(rest.buffer);
    h.setUint16(8, 8, true); h.setUint32(18, packed.length, true); r.setUint16(10, 8, true); r.setUint32(20, packed.length, true);
    r.setUint32(rest.length - 22 + 16, 35 + packed.length, true);
    const [e] = await readZip(new Blob([head, packed, rest]));
    expect(await e.text()).toBe(text);
  });
  it("refuses anything else", async () => { await expect(readZip(new Blob(["not a zip at all, honestly"]))).rejects.toThrow(/couldn't be read/); });
});
