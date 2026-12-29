import { describe, expect, it } from "vitest";
import { filesText, isKnown, openFile, splitNote, withNote, type Paper } from "../src/lib/files";
import { readSheet } from "../src/lib/myfitnesspal";
import { writeZip } from "../src/lib/zip";

const file = (name: string, text: BlobPart, type = "") => new File([text], name, { type });
const zip = async (name: string, all: Record<string, string>) => new File([await writeZip(Object.entries(all).map(([n, t]) => ({ name: n, data: new Blob([t]) })))], name);
const known = async (f: File) => { const x = await openFile(f); return isKnown(x) ? x.kind : "for the coach: " + x.kind; };
const text = async (f: File) => { const x = await openFile(f); return isKnown(x) ? "" : x.text; };

const FOOD = "Date,Meal,Calories,Protein (g)\n2026-12-01,Lunch,500,30", SCAN = "date,Weight(kg),Skeletal Muscle Mass(kg),Body Fat Mass(kg),Percent Body Fat(%)\n20261201093012,94.6,39.8,22.4,23.7";
const LIFTS = "Date,Exercise,Weight,Reps\n2026-12-01,Bench press,80,8";

describe("what a picked file is", () => {
  it("knows the exports the app can bring in by itself", async () => {
    expect(await known(file("Nutrition.csv", FOOD, "text/csv"))).toBe("diary");
    expect(await known(await zip("mfp.zip", { "Nutrition-Summary.csv": FOOD, "Exercise-Summary.csv": "Date,Exercise,Type\n2026-12-01,Run,Cardio" }))).toBe("diary");
    expect(await known(file("InBody.csv", SCAN))).toBe("scans");
    expect(await known(file("export.json", JSON.stringify({ app: "training-ledger", format: 5, tables: {} })))).toBe("export");
    expect(await known(await zip("fat2fit-export.zip", { "data.json": "{}", "photos/a.jpg": "x" }))).toBe("export");
    expect(await known(file("plan.json", JSON.stringify({ app: "fat2fit", plan: {} })))).toBe("plan");
  });
  it("leaves everything else for the coach, as words where it can", async () => {
    expect(await known(file("sheet.PDF", "%PDF-1.4"))).toBe("for the coach: pdf");
    expect(await text(file("notes.txt", "Knee sore"))).toBe("Knee sore");
    expect(await text(file("lifts.csv", LIFTS))).toBe(LIFTS);   // the bar's weight isn't yours
    expect(readSheet(LIFTS).weights).toEqual([]);
    expect(await text(file("other.json", '{"a":1}'))).toBe('{"a":1}');
    expect(await text(file("page.html", "<style>p{}</style><p>Bench &amp; squat</p><p>3 x 5</p>"))).toMatch(/^\s*Bench & squat\s+3 x 5\s*$/);
    expect(await text(await zip("two.zip", { "a.csv": LIFTS, "b.txt": "x" }))).toBe("File: a.csv\n" + LIFTS);
  });
  it("reads Word and Excel files, dates and all", async () => {
    const doc = '<w:document><w:body><w:p><w:r><w:t>Week 1 </w:t></w:r><w:r><w:t>&amp; 2</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Bench</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>3x5</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p/></w:body></w:document>';
    expect(await text(await zip("plan.docx", { "word/document.xml": doc }))).toBe("Week 1 & 2\nBench\t3x5");
    const book = { "xl/workbook.xml": "<workbook/>", "xl/sharedStrings.xml": "<sst><si><t>Date</t></si><si><t>Lift, main</t></si><si><r><t>Bench </t></r><r><t>press</t></r></si></sst>", "xl/styles.xml": '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="0.0&quot;kg&quot;"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>',
      "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>Kg</t></is></c></row><row r="2"><c r="A2" s="1"><v>46357</v></c><c r="B2" t="s"><v>2</v></c><c r="C2"/><c r="D2" s="2"><v>82.5</v></c></row></sheetData></worksheet>' };
    expect(await text(await zip("log.xlsx", book))).toBe('Date,"Lift, main",,Kg\n2026-12-01,Bench press,,82.5');
  });
  it("says in plain words what it can't use, and cuts what's too long", async () => {
    await expect(openFile(file("a.pages", "zzzz"))).rejects.toThrow(/can't read that kind of file/);
    await expect(openFile(file("a.txt", ""))).rejects.toThrow(/is empty/);
    await expect(openFile(file("a.txt", " \n "))).rejects.toThrow(/nothing in/);
    await expect(openFile(file("a.pdf", new Uint8Array(3.1e6)))).rejects.toThrow(/over 3 MB/);
    await expect(openFile(await zip("export.zip", { "apple_health_export/export.xml": "<x/>" }))).rejects.toThrow(/Apple Health/);
    const long = (await openFile(file("long.txt", "x".repeat(50000)))) as Paper;
    expect([long.text!.length, long.cut]).toEqual([40000, true]);
  });
});

describe("what the message says about them", () => {
  const f = (kind: Paper["kind"], name: string, cut = false) => ({ id: name, kind, name, type: "", cut });
  it("is a note at the end, which comes apart again", () => {
    const all = [f("photo", "a.jpg"), f("photo", "b.jpg"), f("pdf", "plan.pdf"), f("text", "log.csv", true)];
    expect(filesText(all)).toBe("2 photos, plan.pdf, log.csv (only the start of it)");
    expect(splitNote(withNote("What's this?", all))).toEqual({ words: "What's this?", files: filesText(all) });
    expect(splitNote(withNote("", [f("photo", "a.jpg")]))).toEqual({ words: "", files: "1 photo" });
    expect(withNote("hello", [])).toBe("hello");
    expect(splitNote("I [attached: it] to the bar")).toEqual({ words: "I [attached: it] to the bar", files: "" });
  });
  it("can't be broken by an odd file name", async () => {
    const x = (await openFile(file("my [plan]\n<v2>.txt", "x"))) as Paper;
    expect(splitNote(withNote("a", [x])).words).toBe("a");
  });
});
