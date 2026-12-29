/* files.ts — what somebody picked: works out what each file is and gets it ready, or says in plain
   words why it can't be used. An export the app knows (its own, a plan, MyFitnessPal, InBody) is
   read right here for free, by the screen it belongs to. Anything else is for the coach to read. */
import { readScanCsv } from "./bodyscan";
import { shrink } from "./image";
import { readSheet } from "./myfitnesspal";
import { readZip } from "./zip";

/** Ready to send. `text` is for files that are only words. `cut` = only the start of it fits. */
export interface Paper { id: string; kind: "photo" | "pdf" | "text"; name: string; type: string; blob?: Blob; url?: string; text?: string; cut?: boolean }
/** An export the app can bring in by itself. diary = food and weight, scans = InBody. */
export interface Known { kind: "export" | "plan" | "diary" | "scans"; file: File }
export const isKnown = (x: Paper | Known): x is Known => "file" in x;

export const ACCEPT = "image/*,application/pdf,.pdf,text/csv,.csv,text/plain,.txt,.md,application/json,.json,application/zip,.zip,.docx,.xlsx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** The most that can go with one message: photos and PDFs before they're packed for sending
    (Vercel's limit), the letters from one file, and the letters from them all. */
export const MOST_BYTES = 3e6, MOST_TEXT = 40000, MOST_PAPER = 60000;
export const bytesIn = (files: Paper[]) => files.reduce((n, f) => n + (f.blob?.size || 0), 0);
export const lettersIn = (files: Paper[]) => files.reduce((n, f) => n + (f.text?.length || 0), 0);
export const fits = (files: Paper[]) => bytesIn(files) <= MOST_BYTES && lettersIn(files) <= MOST_PAPER;

// ---------------- Word and Excel files ----------------
const plain = (xml: string) => xml.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (_, hex: string, n: string) => String.fromCodePoint(parseInt(n, hex ? 16 : 10) || 32)).replace(/&amp;/g, "&");
/** The words in a Word file: a line for each paragraph, and each row of a table on one line. */
export function wordText(xml: string): string {
  return plain(xml.replace(/<w:tab\b[^>]*\/>/g, "\t").replace(/<w:br\b[^>]*\/>/g, "\n").replace(/<\/w:p>(?=\s*<\/w:tc>)/g, "\t").replace(/<\/w:p>|<\/w:tr>/g, "\n")).replace(/\t+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
/** Which cell styles in a spreadsheet are dates. Without this, a date is just a number like 46385. */
function dateStyles(xml: string): Set<number> {
  const own = new Map(Array.from(xml.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g), (m) => [Number(m[1]), m[2]])), out = new Set<number>();
  Array.from((/<cellXfs\b[\s\S]*?<\/cellXfs>/.exec(xml)?.[0] || "").matchAll(/<xf\b[^>]*numFmtId="(\d+)"/g)).forEach((m, i) => {
    const id = Number(m[1]), code = (own.get(id) || "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
    if ((id >= 14 && id <= 17) || id === 22 || /[dy]/i.test(code)) out.add(i);
  });
  return out;
}
const columnOf = (ref: string) => (/^[A-Z]+/.exec(ref)?.[0] || "").split("").reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
/** One sheet's cells, as lines with commas between them. */
export function sheetText(xml: string, shared: string[], dates = new Set<number>()): string {
  return Array.from(xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g), (row) => {
    const cells: string[] = [];
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const is = (name: string) => new RegExp("\\b" + name + '="([^"]*)"').exec(c[1])?.[1], v = plain(/<v>([\s\S]*?)<\/v>/.exec(c[2] || "")?.[1] || ""), n = Number(v);
      let at = columnOf(is("r") || ""); if (at < 0) at = cells.length;
      while (cells.length < at && cells.length < 200) cells.push("");
      cells[at] = is("t") === "s" ? shared[n] || "" : is("t") === "inlineStr" ? plain(c[2] || "") : v && dates.has(Number(is("s"))) && n > 20000 && n < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10) : v;
    }
    return cells.map((x) => (/[,"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x)).join(",").replace(/,+$/, "");
  }).filter(Boolean).join("\n");
}

// ---------------- what is it? ----------------
const tooBig = (what: string) => new Error("That " + what + " is over 3 MB, which is too big to send. Take a screenshot of the part you need instead.");
const paper = (kind: Paper["kind"], name: string, type: string, more: Partial<Paper>): Paper => ({ id: crypto.randomUUID(), kind, name: name.replace(/[[\]<>\r\n]/g, " ").trim().slice(0, 80) || "file", type, ...more });
const words = (name: string, text: string): Paper => {
  if (!text.trim()) throw new Error("There's nothing in “" + name + "” to read.");
  return paper("text", name, "text/plain", { text: text.slice(0, MOST_TEXT), cut: text.length > MOST_TEXT });
};
const worked = (f: () => unknown) => { try { return !!f(); } catch { return false; } };

async function openZip(file: File): Promise<Paper | Known> {
  const all = (await readZip(file)).filter((e) => !/__MACOSX|\.DS_Store/.test(e.name)), find = (re: RegExp) => all.find((e) => re.test(e.name)), text = async (re: RegExp) => (await find(re)?.text()) || "";
  if (find(/^word\/document\.xml$/)) return words(file.name, wordText(await text(/^word\/document\.xml$/)));
  if (find(/^xl\/workbook\.xml$/)) {
    const shared = Array.from((await text(/^xl\/sharedStrings\.xml$/)).matchAll(/<si>([\s\S]*?)<\/si>/g), (m) => plain(m[1])), dates = dateStyles(await text(/^xl\/styles\.xml$/));
    const sheets = await Promise.all(all.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name)).slice(0, 8).map(async (e) => sheetText(await e.text(), shared, dates)));
    return known(file, sheets.filter(Boolean).join("\n\n"), sheets.length === 1);
  }
  if (find(/(^|\/)data\.json$/)) return { kind: "export", file };
  if (find(/export\.xml$/)) throw new Error("An Apple Health export is too big for the app to read. Send screenshots of the parts you want instead.");
  const csvs = await Promise.all(all.filter((e) => /\.csv$/i.test(e.name)).map(async (e) => ({ name: e.name, text: await e.text() })));
  if (csvs.some((c) => worked(() => { const r = readSheet(c.text); return r.meals.length || r.weights.length; }))) return { kind: "diary", file };
  if (csvs.length) return words(file.name, csvs.map((c) => "File: " + c.name + "\n" + c.text).join("\n\n"));
  throw new Error("There's nothing in that zip the app can read. Send what's inside it on its own.");
}
/** A spreadsheet the app knows its way round, or just its words. */
function known(file: File, text: string, whole = true): Paper | Known {
  if (whole && /\.csv$/i.test(file.name)) {
    if (worked(() => readScanCsv(text).scans.length)) return { kind: "scans", file };
    if (worked(() => { const r = readSheet(text); return r.meals.length || r.weights.length; })) return { kind: "diary", file };
  }
  return words(file.name, text);
}

/** Work out what a file is, and get it ready. Throws something to show if it can't be used. */
export async function openFile(file: File): Promise<Paper | Known> {
  const { name, type } = file, start = new Uint8Array(await file.slice(0, 4).arrayBuffer()), magic = String.fromCharCode(...start), ends = (re: RegExp) => re.test(name);
  if (!file.size) throw new Error("“" + name + "” is empty.");
  if (magic === "%PDF" || type === "application/pdf" || ends(/\.pdf$/i)) {
    if (file.size > MOST_BYTES) throw tooBig("PDF");
    return paper("pdf", name, "application/pdf", { blob: file.slice(0, file.size, "application/pdf") });
  }
  if (/^image\//.test(type) || ends(/\.(jpe?g|png|webp|gif|heic|heif)$/i)) {
    const { blob } = await shrink(file, 1600, 0.82);
    return paper("photo", name, "image/jpeg", { blob, url: URL.createObjectURL(blob) });
  }
  if (magic.startsWith("PK")) return openZip(file);
  if (ends(/\.(csv|tsv|txt|md|json|html?|log|tcx|gpx|xml)$/i) || /^text\/|json|csv/.test(type)) {
    const text = await file.slice(0, 2e6).text();
    if (ends(/\.json$/i) || /json/.test(type)) {
      const app = (() => { try { return (JSON.parse(text) as { app?: string } | null)?.app; } catch { return ""; } })();
      if (app === "fat2fit") return { kind: "plan", file };
      if (app === "training-ledger" || /^\s*\{\s*"app"\s*:\s*"training-ledger"/.test(text)) return { kind: "export", file };
    }
    return known(file, ends(/\.html?$/i) ? plain(text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<br|<\/(p|tr|div|li|h\d)>/gi, "\n$&")) : text);
  }
  throw new Error("The app can't read that kind of file. Send a photo or screenshot, a PDF, or a CSV, Excel or Word file.");
}

// ---------------- what the message says about them ----------------
/** "2 photos, plan.pdf" */
export function filesText(files: Pick<Paper, "kind" | "name" | "cut">[]): string {
  const n = files.filter((f) => f.kind === "photo").length;
  return [...(n ? [n + (n === 1 ? " photo" : " photos")] : []), ...files.filter((f) => f.kind !== "photo").map((f) => f.name + (f.cut ? " (only the start of it)" : ""))].join(", ");
}
/** The files themselves are never stored. The message just says there were some. */
export const withNote = (text: string, files: Paper[]) => (files.length ? (text ? text + "\n" : "") + "[attached: " + filesText(files) + "]" : text);
export function splitNote(text: string): { words: string; files: string } {
  const m = /^([\s\S]*?)\n?\[attached: ([^\]\n]+)\]$/.exec(text);
  return m ? { words: m[1], files: m[2] } : { words: text, files: "" };
}
