/* charts.ts — tiny dependency-free SVG line chart over dates.
   Returns an SVG string (all text is escaped). `faint` draws a second, quieter set of dots
   behind the line (daily weigh-ins behind their weekly average). */
import { daysBetween, shortDate } from "./dates";
export interface SeriesPoint { date: string; value: number }

function esc(s: unknown): string {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as Record<string, string>)[c]);
}

function niceStep(range: number): number {
  if (range <= 0) return 5;
  const raw = range / 4;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow;
  const step = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return step * pow;
}

export function lineChart(series: SeriesPoint[], opts: { label: string; unit?: string; faint?: SeriesPoint[]; target?: number | null; targetLabel?: string }): string {
  if (!series.length) return "";
  const W = 340, H = 190, m = { top: 18, right: 16, bottom: 26, left: 36 };
  const every = series.concat(opts.faint || []);
  const day0 = every.reduce((a, p) => (p.date < a ? p.date : a), every[0].date);
  const xs = every.map((p) => daysBetween(day0, p.date));
  const kgs = every.map((p) => p.value).concat(opts.target != null ? [opts.target] : []);
  let xMax = Math.max(...xs), xMin = 0;
  if (xMax === 0) { xMin = -1; xMax = 1; }
  const kMin = Math.min(...kgs), kMax = Math.max(...kgs);
  const pad = Math.max((kMax - kMin) * 0.15, 1);
  const yLo = Math.max(0, kMin - pad), yHi = kMax + pad;
  const x = (d: string) => m.left + (daysBetween(day0, d) - xMin) / (xMax - xMin) * (W - m.left - m.right);
  const y = (k: number) => m.top + (1 - (k - yLo) / (yHi - yLo)) * (H - m.top - m.bottom);

  let svg = '<svg viewBox="0 0 ' + W + " " + H + '" class="chart-svg" role="img" aria-label="' + esc(opts.label) + '">';
  const step = niceStep(yHi - yLo);
  for (let gy = Math.ceil(yLo / step) * step; gy <= yHi + 0.001; gy += step) {
    const yy = y(gy);
    svg += '<line x1="' + m.left + '" y1="' + yy.toFixed(1) + '" x2="' + (W - m.right) + '" y2="' + yy.toFixed(1) + '" class="chart-grid"/>' +
      '<text x="' + (m.left - 7) + '" y="' + (yy + 3.5).toFixed(1) + '" class="chart-lab" text-anchor="end">' + Math.round(gy * 10) / 10 + "</text>";
  }
  if (opts.target != null) svg += '<line x1="' + m.left + '" y1="' + y(opts.target).toFixed(1) + '" x2="' + (W - m.right) + '" y2="' + y(opts.target).toFixed(1) + '" class="chart-target"/>' +
    '<text x="' + (m.left + 3) + '" y="' + (y(opts.target) + (series[0].value >= opts.target ? 12 : -5)).toFixed(1) + '" class="chart-lab chart-goal">' + esc(opts.targetLabel || "") + "</text>";
  const first = series[0], last = series[series.length - 1];
  svg += '<text x="' + x(first.date).toFixed(1) + '" y="' + (H - 7) + '" class="chart-lab" text-anchor="' + (series.length > 1 ? "start" : "middle") + '">' + esc(shortDate(first.date)) + "</text>";
  if (series.length > 1 && x(last.date) - x(first.date) > 90) svg += '<text x="' + x(last.date).toFixed(1) + '" y="' + (H - 7) + '" class="chart-lab" text-anchor="end">' + esc(shortDate(last.date)) + "</text>";
  for (const p of opts.faint || []) svg += '<circle cx="' + x(p.date).toFixed(1) + '" cy="' + y(p.value).toFixed(1) + '" r="2.2" class="chart-faint"/>';
  svg += '<polyline points="' + series.map((p) => x(p.date).toFixed(1) + "," + y(p.value).toFixed(1)).join(" ") + '" class="chart-line"/>';
  if (series.length < 40) for (const p of series) svg += '<circle cx="' + x(p.date).toFixed(1) + '" cy="' + y(p.value).toFixed(1) + '" r="3" class="chart-dot"/>';
  const ly = Math.max(y(last.value) - 9, 11);
  svg += '<text x="' + Math.min(x(last.date), W - m.right).toFixed(1) + '" y="' + ly.toFixed(1) + '" class="chart-last" text-anchor="' + (series.length > 1 ? "end" : "middle") + '">' + Math.round(last.value * 10) / 10 + (opts.unit || "") + "</text>";
  return svg + "</svg>";
}
