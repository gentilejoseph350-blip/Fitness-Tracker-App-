/* charts.js — tiny dependency-free SVG line charts of logged actual weights.
   Series: [{ week, kg, reps }]. Returns an SVG string sized to its container. */
(function () {
  "use strict";

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function niceStep(range) {
    if (range <= 0) return 5;
    var raw = range / 4;
    var pow = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / pow;
    var step = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
    return step * pow;
  }

  function lineChart(series, opts) {
    opts = opts || {};
    var W = 320, H = 190;
    var m = { top: 14, right: 14, bottom: 26, left: 38 };
    var color = opts.color || "#FFB020";
    var unit = opts.unit || "kg";
    var prefix = opts.prefix || "";

    if (!series || series.length === 0) {
      return '<div class="chart-empty">No logged lifts yet — complete a ' +
        esc(opts.liftName || "session") + ' to start the line.</div>';
    }

    var iw = W - m.left - m.right;
    var ih = H - m.top - m.bottom;

    var weeks = series.map(function (p) { return p.week; });
    var kgs = series.map(function (p) { return p.kg; });
    var wMin = Math.min.apply(null, weeks), wMax = Math.max.apply(null, weeks);
    if (wMin === wMax) { wMin -= 1; wMax += 1; }
    var kMin = Math.min.apply(null, kgs), kMax = Math.max.apply(null, kgs);
    var pad = Math.max((kMax - kMin) * 0.15, 2.5);
    var yLo = Math.max(0, Math.floor((kMin - pad)));
    var yHi = Math.ceil(kMax + pad);
    if (yLo === yHi) yHi = yLo + 5;

    function x(w) { return m.left + (w - wMin) / (wMax - wMin) * iw; }
    function y(k) { return m.top + (1 - (k - yLo) / (yHi - yLo)) * ih; }

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(opts.liftName || "progression") + ' chart">';

    // y gridlines + labels
    var step = niceStep(yHi - yLo);
    var gy = Math.ceil(yLo / step) * step;
    for (; gy <= yHi + 0.001; gy += step) {
      var yy = y(gy);
      svg += '<line x1="' + m.left + '" y1="' + yy.toFixed(1) + '" x2="' + (W - m.right) + '" y2="' + yy.toFixed(1) + '" class="chart-grid"/>';
      svg += '<text x="' + (m.left - 6) + '" y="' + (yy + 3).toFixed(1) + '" class="chart-ylab">' + gy + '</text>';
    }

    // x labels (weeks at each point, thinned if crowded)
    var labelEvery = series.length > 8 ? Math.ceil(series.length / 8) : 1;
    series.forEach(function (p, i) {
      if (i % labelEvery === 0 || i === series.length - 1) {
        svg += '<text x="' + x(p.week).toFixed(1) + '" y="' + (H - 8) + '" class="chart-xlab">' + p.week + '</text>';
      }
    });
    svg += '<text x="' + (m.left + iw / 2) + '" y="' + (H - 8) + '" class="chart-axis-title" text-anchor="middle" opacity="0"></text>';

    // area + line
    var linePts = series.map(function (p) { return x(p.week).toFixed(1) + "," + y(p.kg).toFixed(1); });
    var areaD = "M" + x(series[0].week).toFixed(1) + "," + y(yLo).toFixed(1) +
      " L" + linePts.join(" L") +
      " L" + x(series[series.length - 1].week).toFixed(1) + "," + y(yLo).toFixed(1) + " Z";
    var gid = "g" + Math.random().toString(36).slice(2, 7);
    svg += '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + color + '" stop-opacity="0.28"/>' +
      '<stop offset="1" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>';
    svg += '<path d="' + areaD + '" fill="url(#' + gid + ')" stroke="none"/>';
    svg += '<polyline points="' + linePts.join(" ") + '" fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';

    // points
    series.forEach(function (p) {
      svg += '<circle cx="' + x(p.week).toFixed(1) + '" cy="' + y(p.kg).toFixed(1) + '" r="3.4" fill="#0B0C0E" stroke="' + color + '" stroke-width="2"/>';
    });

    // last value badge — pinned to the right margin, clamped inside the plot
    var last = series[series.length - 1];
    var lx = W - m.right;
    var ly = Math.min(Math.max(y(last.kg) - 10, m.top + 11), H - m.bottom - 4);
    svg += '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" class="chart-last" text-anchor="end" fill="' + color + '">' + prefix + last.kg + '</text>';

    svg += '</svg>';
    return svg;
  }

  window.Charts = { lineChart: lineChart };
})();
