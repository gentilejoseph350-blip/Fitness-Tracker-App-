/* charts.ts — tiny dependency-free SVG line chart, ported unchanged from js/charts.js.
   Returns an SVG string (all text is escaped). */
export interface SeriesPoint { week: number; kg: number; reps: string | null }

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

export function lineChart(series: SeriesPoint[], opts: { color?: string; prefix?: string; liftName?: string } = {}): string {
  const W = 320, H = 190;
  const m = { top: 14, right: 14, bottom: 26, left: 38 };
  const color = opts.color || "#FFB020";
  const prefix = opts.prefix || "";

  if (!series || series.length === 0) {
    return '<div class="chart-empty">No logged lifts yet — complete a ' + esc(opts.liftName || "session") + " to start the line.</div>";
  }
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;
  const weeks = series.map((p) => p.week);
  const kgs = series.map((p) => p.kg);
  let wMin = Math.min(...weeks), wMax = Math.max(...weeks);
  if (wMin === wMax) { wMin -= 1; wMax += 1; }
  const kMin = Math.min(...kgs), kMax = Math.max(...kgs);
  const pad = Math.max((kMax - kMin) * 0.15, 2.5);
  const yLo = Math.max(0, Math.floor(kMin - pad));
  let yHi = Math.ceil(kMax + pad);
  if (yLo === yHi) yHi = yLo + 5;
  const x = (w: number) => m.left + (w - wMin) / (wMax - wMin) * iw;
  const y = (k: number) => m.top + (1 - (k - yLo) / (yHi - yLo)) * ih;

  let svg = '<svg viewBox="0 0 ' + W + " " + H + '" class="chart-svg" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(opts.liftName || "progression") + ' chart">';
  const step = niceStep(yHi - yLo);
  for (let gy = Math.ceil(yLo / step) * step; gy <= yHi + 0.001; gy += step) {
    const yy = y(gy);
    svg += '<line x1="' + m.left + '" y1="' + yy.toFixed(1) + '" x2="' + (W - m.right) + '" y2="' + yy.toFixed(1) + '" class="chart-grid"/>';
    svg += '<text x="' + (m.left - 6) + '" y="' + (yy + 3).toFixed(1) + '" class="chart-ylab">' + gy + "</text>";
  }
  const labelEvery = series.length > 8 ? Math.ceil(series.length / 8) : 1;
  series.forEach((p, i) => {
    if (i % labelEvery === 0 || i === series.length - 1) {
      svg += '<text x="' + x(p.week).toFixed(1) + '" y="' + (H - 8) + '" class="chart-xlab">' + p.week + "</text>";
    }
  });
  const linePts = series.map((p) => x(p.week).toFixed(1) + "," + y(p.kg).toFixed(1));
  const areaD = "M" + x(series[0].week).toFixed(1) + "," + y(yLo).toFixed(1) + " L" + linePts.join(" L") +
    " L" + x(series[series.length - 1].week).toFixed(1) + "," + y(yLo).toFixed(1) + " Z";
  const gid = "g" + Math.random().toString(36).slice(2, 7);
  svg += '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="' + color + '" stop-opacity="0.28"/>' +
    '<stop offset="1" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>';
  svg += '<path d="' + areaD + '" fill="url(#' + gid + ')" stroke="none"/>';
  svg += '<polyline points="' + linePts.join(" ") + '" fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';
  series.forEach((p) => {
    svg += '<circle cx="' + x(p.week).toFixed(1) + '" cy="' + y(p.kg).toFixed(1) + '" r="3.4" fill="#0B0C0E" stroke="' + color + '" stroke-width="2"/>';
  });
  const last = series[series.length - 1];
  const lx = W - m.right;
  const ly = Math.min(Math.max(y(last.kg) - 10, m.top + 11), H - m.bottom - 4);
  svg += '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" class="chart-last" text-anchor="end" fill="' + color + '">' + prefix + last.kg + "</text>";
  return svg + "</svg>";
}
