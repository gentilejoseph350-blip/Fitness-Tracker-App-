/* calc.js — weight engine.
   Resolves each session's prescribed segments into concrete kg, given the
   athlete's current 1RMs and rounding preference. Pure functions on window.Calc. */
(function () {
  "use strict";

  var P = window.PROGRAMME;

  // lift key -> type ("barbell" | "addedload")
  var LIFT_TYPE = {};
  var LIFT_NAME = {};
  P.meta.lifts.forEach(function (l) { LIFT_TYPE[l.key] = l.type; LIFT_NAME[l.key] = l.name; });

  function roundTo(value, step) {
    if (!step || step <= 0) step = 2.5;
    return Math.round(value / step) * step;
  }

  // Trim trailing .0 (122.5 -> "122.5", 120 -> "120")
  function fmtKg(n) {
    if (n == null || isNaN(n)) return "";
    return (Math.round(n * 100) / 100).toString();
  }

  function phaseOfWeek(week) {
    for (var i = 0; i < P.phases.length; i++) {
      var ph = P.phases[i];
      if (week >= ph.weekStart && week <= ph.weekEnd) return ph;
    }
    return P.phases[0];
  }

  // Resolve one segment to { kg, isRange, range, computed, pct, label, sets, reps, note }
  function resolveSegment(seg, liftKey, oneRepMaxes, step) {
    var type = LIFT_TYPE[liftKey];
    var out = {
      label: seg.label || "work",
      sets: seg.sets,
      reps: seg.reps,
      pct: seg.pct,
      note: seg.note || null,
      isRange: false,
      range: null,
      kg: null,
      computed: false,
      type: type
    };
    if (seg.kgRange) {
      out.isRange = true;
      out.range = seg.kgRange.slice();
      return out;
    }
    if (seg.kg != null) {
      out.kg = seg.kg;
      return out;
    }
    if (seg.pct != null) {
      var oneRM = oneRepMaxes[liftKey];
      if (oneRM != null && !isNaN(oneRM)) {
        out.kg = roundTo(oneRM * seg.pct / 100, step);
        out.computed = true;
      }
      return out;
    }
    return out; // nothing resolvable (e.g. test week has no segments anyway)
  }

  // "4×4", "1×AMRAP", "2×6"
  function schemeText(seg) {
    if (seg.sets == null && seg.reps == null) return "";
    var sets = seg.sets == null ? "" : seg.sets;
    var reps = seg.reps == null ? "" : seg.reps;
    if (sets === "" ) return reps;
    return sets + "×" + reps;
  }

  // The weight text for a resolved segment, aware of added-load lifts.
  function weightText(rseg) {
    if (rseg.type === "addedload") {
      if (rseg.isRange) {
        if (rseg.range[0] === 0 && rseg.range[1] === 0) return "Bodyweight";
        return "BW +" + fmtKg(rseg.range[0]) + "–" + fmtKg(rseg.range[1]) + " kg";
      }
      if (rseg.kg != null) {
        if (rseg.kg === 0) return "Bodyweight";
        return "BW +" + fmtKg(rseg.kg) + " kg";
      }
      return null;
    }
    // barbell
    if (rseg.isRange) return fmtKg(rseg.range[0]) + "–" + fmtKg(rseg.range[1]) + " kg";
    if (rseg.kg != null) return fmtKg(rseg.kg) + " kg";
    return null;
  }

  // Big headline shown on the card. Returns { big, unit, sub, kind }
  //  kind: "weight" | "range" | "bw" | "test" | "amrap" | "none"
  function headline(rsegs, liftMeta) {
    if (!rsegs.length) return { big: "—", unit: "", sub: "", kind: "none" };
    // headline = the "top"/first working segment
    var head = rsegs[0];
    var addedload = head.type === "addedload";
    if (head.isRange) {
      if (addedload && head.range[0] === 0 && head.range[1] === 0)
        return { big: "BW", unit: "", sub: "", kind: "bw" };
      var pfx = addedload ? "+" : "";
      return { big: pfx + fmtKg(head.range[0]) + "–" + fmtKg(head.range[1]), unit: "kg", sub: "", kind: "range" };
    }
    if (head.kg != null) {
      if (addedload && head.kg === 0) return { big: "BW", unit: "", sub: "", kind: "bw" };
      var big = (addedload ? "+" : "") + fmtKg(head.kg);
      return { big: big, unit: "kg", sub: "", kind: "weight" };
    }
    return { big: "—", unit: "", sub: "", kind: "none" };
  }

  // The default number to pre-fill the "actual weight" logging field with.
  function suggestedLogWeight(rsegs) {
    if (!rsegs.length) return null;
    var head = rsegs[0];
    if (head.kg != null) return head.kg;
    if (head.isRange) {
      var mid = (head.range[0] + head.range[1]) / 2;
      return Math.round(mid * 100) / 100;
    }
    return null;
  }

  /* Full computed target for a main-lift session.
     Returns null for conditioning (no main lift). */
  function targetFor(week, liftKey, oneRepMaxes, step) {
    if (!liftKey) return null;
    var wk = P.weeks[week - 1];
    var lift = wk.lifts[liftKey];
    if (!lift) return null;
    var rsegs = (lift.segments || []).map(function (s) {
      return resolveSegment(s, liftKey, oneRepMaxes, step);
    });
    var liftMeta = { key: liftKey, name: LIFT_NAME[liftKey], type: LIFT_TYPE[liftKey] };
    var isTest = wk.isTest || rsegs.length === 0;
    var head;
    if (isTest) {
      head = { big: "TEST", unit: "", sub: "", kind: "test" };
    } else if (rsegs.length && rsegs[0].reps === "AMRAP") {
      var h0 = headline(rsegs, liftMeta);
      head = { big: h0.big, unit: h0.unit, sub: "", kind: "amrap" };
    } else {
      head = headline(rsegs, liftMeta);
    }
    return {
      week: week,
      lift: liftMeta,
      isTest: isTest,
      isDeload: !!wk.isDeload,
      note: lift.note || null,
      segments: rsegs,
      headline: head,
      // any computed segment means we auto-calculated from a 1RM
      computed: rsegs.some(function (s) { return s.computed; }),
      hasOneRM: oneRepMaxes[liftKey] != null,
      suggestedWeight: suggestedLogWeight(rsegs)
    };
  }

  /* Flatten a computed target into per-set rows (one row per prescription segment,
     each carrying its own resolved weight + the number of sets in it). Used to render
     a weight box per line and a reps box per set. */
  function perSetTargets(t) {
    var rows = [], gi = 0, top = null;
    (t.segments || []).forEach(function (s, idx) {
      var kg = null, rangeText = null, isRange = false;
      if (s.isRange) { isRange = true; rangeText = weightText(s); kg = (s.range[0] + s.range[1]) / 2; }
      else if (s.kg != null) kg = s.kg;
      var count = s.sets || 1;
      rows.push({
        segIndex: idx, label: s.label || "work", kg: kg,
        isRange: isRange, rangeText: rangeText, reps: s.reps, count: count,
        start: gi, addedload: t.lift.type === "addedload", pct: s.pct, note: s.note || null
      });
      if (kg != null && (top == null || kg > top)) top = kg;
      gi += count;
    });
    return { rows: rows, totalSets: gi, topWeight: top };
  }

  /* Accessory (supplementary) weight estimates. The plan doesn't prescribe accessory
     loads, so these are sensible guides: anchored to a % of a main 1RM where that makes
     sense, otherwise an absolute base, climbing ~inc kg per week within each 5-week block
     and easing on the deload/test week. Always editable + saved per session in the UI. */
  var ACCESSORY_MODELS = {
    "Romanian Deadlift":        { anchor: "deadlift", pct: 0.60, inc: 2.5, kind: "barbell" },
    "Bulgarian Split Squat":    { base: 20, inc: 2.5, kind: "db", perHand: true },
    "Leg Curl":                 { base: 40, inc: 2.5, kind: "machine" },
    "Standing Calf Raise":      { base: 60, inc: 5, kind: "machine" },
    "Overhead Press":           { anchor: "bench", pct: 0.60, inc: 2.5, kind: "barbell" },
    "Incline DB Press":         { anchor: "bench", pct: 0.35, inc: 2.5, kind: "db", perHand: true },
    "Cable Lateral Raise":      { base: 10, inc: 1.25, kind: "cable", perHand: true },
    "Lateral Raise":            { base: 10, inc: 1.25, kind: "db", perHand: true },
    "Triceps Rope Pushdown":    { base: 25, inc: 2.5, kind: "cable" },
    "Front Squat or Leg Press": { anchor: "squat", pct: 0.70, inc: 2.5, kind: "barbell" },
    "Front Squat":              { anchor: "squat", pct: 0.70, inc: 2.5, kind: "barbell" },
    "Leg Press or Split Squat": { anchor: "squat", pct: 1.30, inc: 5, kind: "machine" },
    "Walking Lunge":            { base: 20, inc: 2.5, kind: "db", perHand: true },
    "Hip Thrust":               { anchor: "deadlift", pct: 0.80, inc: 5, kind: "barbell" },
    "Hanging Leg Raise":        { kind: "bw" },
    "Barbell Row":              { anchor: "deadlift", pct: 0.55, inc: 2.5, kind: "barbell" },
    "Barbell/Cable Row":        { anchor: "deadlift", pct: 0.55, inc: 2.5, kind: "barbell" },
    "Explosive Row (fast concentric)": { anchor: "deadlift", pct: 0.45, inc: 2.5, kind: "barbell" },
    "Face Pull":                { base: 20, inc: 1.25, kind: "cable" },
    "Face Pull + Curl superset":{ base: 15, inc: 1.25, kind: "cable" },
    "DB Bicep Curl":            { base: 12, inc: 1.25, kind: "db", perHand: true },
    "Rear Delt Fly":            { base: 8, inc: 1.25, kind: "db", perHand: true },
    "Box Jump or Jump Squat":   { kind: "plyo" },
    "Plyo Push-up or Med Ball Chest Pass": { kind: "plyo" },
    "Broad Jump":               { kind: "plyo" }
  };

  function accessoryEstimate(name, week, oneRepMaxes, step) {
    var m = ACCESSORY_MODELS[name] || { base: 20, inc: 2.5, kind: "other" };
    if (m.kind === "bw") return { kind: "bw" };
    if (m.kind === "plyo") return { kind: "plyo" };
    var anchor = m.anchor ? ((oneRepMaxes[m.anchor] || 0) * m.pct) : (m.base || 0);
    var idx = (week - 1) % 5; // 0..4 within the 5-week block
    var val = idx === 4 ? anchor * 0.6 : anchor + (m.inc || 2.5) * idx;
    var rstep = (m.kind === "db" || m.kind === "cable") ? 1.25 : 2.5;
    val = Math.round(val / rstep) * rstep;
    if (val < 0) val = 0;
    return { kind: "weight", kg: val, perHand: !!m.perHand };
  }

  window.Calc = {
    roundTo: roundTo,
    fmtKg: fmtKg,
    phaseOfWeek: phaseOfWeek,
    schemeText: schemeText,
    weightText: weightText,
    resolveSegment: resolveSegment,
    targetFor: targetFor,
    perSetTargets: perSetTargets,
    accessoryEstimate: accessoryEstimate,
    LIFT_TYPE: LIFT_TYPE,
    LIFT_NAME: LIFT_NAME
  };
})();
