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

  window.Calc = {
    roundTo: roundTo,
    fmtKg: fmtKg,
    phaseOfWeek: phaseOfWeek,
    schemeText: schemeText,
    weightText: weightText,
    resolveSegment: resolveSegment,
    targetFor: targetFor,
    LIFT_TYPE: LIFT_TYPE,
    LIFT_NAME: LIFT_NAME
  };
})();
