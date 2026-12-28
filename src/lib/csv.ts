/* csv.ts — reads a spreadsheet saved as text (.csv), quotes and all. */
export function readCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, ""), first = t.slice(0, (t + "\n").indexOf("\n"));
  const comma = [",", ";", "\t"].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c !== '"') cell += c; else if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === comma) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}
/** Which column is which, by its heading. -1 = not there. */
export const column = (head: string[], re: RegExp) => head.findIndex((h) => re.test(h));
/** "1,234.5" → 1234.5. Empty or not a number = null. */
export function cellNumber(x: string | undefined): number | null {
  const t = (x || "").replace(/,(?=\d{3}\b)/g, "").replace(",", ".").replace(/[^\d.-]/g, "");
  return t && isFinite(Number(t)) ? Number(t) : null;
}
/** Dates as 2027-01-31 whatever they came as (20270131093012 too). With 03/04/2027 the day comes
    first, unless a date in the same column shows it can't. null = not a date. */
export function readDates(cells: string[]): (string | null)[] {
  const parts = cells.map((c) => /^(\d{4})(\d{2})(\d{2})(?:\d{4}|\d{6})?$/.exec(c.trim()) || /^(\d{1,4})[-/.] ?(\d{1,2})[-/.] ?(\d{1,4})/.exec(c.trim()));
  const monthFirst = parts.some((p) => p && p[1].length < 3 && Number(p[2]) > 12) && !parts.some((p) => p && p[1].length < 3 && Number(p[1]) > 12);
  return parts.map((p) => {
    if (!p) return null;
    const [y, m, d] = p[1].length === 4 ? [p[1], p[2], p[3]] : [p[3].length === 2 ? "20" + p[3] : p[3], monthFirst ? p[1] : p[2], monthFirst ? p[2] : p[1]];
    const iso = y + "-" + m.padStart(2, "0") + "-" + d.padStart(2, "0"), at = new Date(iso + "T12:00:00Z");
    return y.length === 4 && !isNaN(at.getTime()) && at.toISOString().slice(0, 10) === iso ? iso : null;
  });
}
