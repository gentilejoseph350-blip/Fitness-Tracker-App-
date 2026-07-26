/* store.js — all mutable, device-local state (localStorage).
   The programme itself (window.PROGRAMME) is read-only and never stored here. */
(function () {
  "use strict";

  var P = window.PROGRAMME;
  var KEY = "ftrack.v1";

  var DEFAULT_1RM = { squat: 150, bench: 120, deadlift: 210, pullup: 45 };

  function todayISO() { return new Date().toISOString(); }
  function todayDate() { return new Date().toISOString().slice(0, 10); }

  function defaults() {
    return {
      version: 1,
      oneRepMaxes: Object.assign({}, DEFAULT_1RM),
      oneRepMaxHistory: P.meta.lifts.map(function (l) {
        return { date: todayDate(), lift: l.key, kg: DEFAULT_1RM[l.key], source: "placeholder" };
      }),
      logs: {},
      settings: { currentWeek: 1, roundingKg: 2.5, createdAt: todayISO(), placeholdersSet: true }
    };
  }

  var state = null;

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) { state = defaults(); persist(); return state; }
      var parsed = JSON.parse(raw);
      state = migrate(parsed);
      return state;
    } catch (e) {
      console.warn("State load failed, starting fresh:", e);
      state = defaults();
      return state;
    }
  }

  function migrate(s) {
    var d = defaults();
    if (!s || typeof s !== "object") return d;
    s.version = 1;
    s.oneRepMaxes = Object.assign({}, d.oneRepMaxes, s.oneRepMaxes || {});
    s.oneRepMaxHistory = Array.isArray(s.oneRepMaxHistory) ? s.oneRepMaxHistory : d.oneRepMaxHistory;
    s.logs = s.logs && typeof s.logs === "object" ? s.logs : {};
    Object.keys(s.logs).forEach(function (id) {
      var l = s.logs[id];
      if (!l || typeof l !== "object") { delete s.logs[id]; return; }
      if (!l.segWeights) l.segWeights = {};
      if (!l.setReps) l.setReps = {};
      if (!l.accessoriesDone) l.accessoriesDone = {};
      if (!l.accessoryWeights) l.accessoryWeights = {};
      // fold legacy single weight/reps into the per-set shape
      if (l.actualWeight != null && Object.keys(l.segWeights).length === 0) l.segWeights["0"] = Number(l.actualWeight);
      if (l.actualReps != null && l.actualReps !== "" && Object.keys(l.setReps).length === 0) l.setReps["0"] = l.actualReps;
    });
    s.settings = Object.assign({}, d.settings, s.settings || {});
    if (typeof s.settings.roundingKg !== "number") s.settings.roundingKg = 2.5;
    if (typeof s.settings.currentWeek !== "number") s.settings.currentWeek = 1;
    return s;
  }

  var saveTimer = null;
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { console.error("Save failed", e); }
  }
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 120);
  }

  // ---- session ids ----
  function sid(week, slot) { return "w" + week + "-" + slot; }

  // ---- getters ----
  function get() { return state; }
  function oneRepMaxes() { return state.oneRepMaxes; }
  function roundingKg() { return state.settings.roundingKg; }
  function currentWeek() { return state.settings.currentWeek; }
  function log(id) { return state.logs[id] || null; }

  // ---- mutations ----
  function setCurrentWeek(w) {
    w = Math.max(1, Math.min(40, w | 0));
    state.settings.currentWeek = w;
    scheduleSave();
    return w;
  }

  function setRounding(step) {
    state.settings.roundingKg = step;
    scheduleSave();
  }

  function setOneRM(lift, kg, source) {
    kg = Number(kg);
    if (isNaN(kg)) return;
    var prev = state.oneRepMaxes[lift];
    state.oneRepMaxes[lift] = kg;
    if (state.settings.placeholdersSet) state.settings.placeholdersSet = false;
    if (prev !== kg) {
      state.oneRepMaxHistory.push({ date: todayDate(), lift: lift, kg: kg, source: source || "manual" });
    }
    scheduleSave();
  }

  function ensureLog(id) {
    if (!state.logs[id]) {
      state.logs[id] = {
        done: false, notes: "", format: 1,
        segWeights: {},        // { segIndex: kg used for that prescription line }
        setReps: {},           // { globalSetIndex: reps achieved }
        accessoriesDone: {},   // { accessoryName: true }
        accessoryWeights: {}   // { accessoryName: kg used }
      };
    }
    var l = state.logs[id];
    if (!l.segWeights) l.segWeights = {};
    if (!l.setReps) l.setReps = {};
    if (!l.accessoriesDone) l.accessoriesDone = {};
    if (!l.accessoryWeights) l.accessoryWeights = {};
    return l;
  }

  function setSegWeight(id, segIndex, kg) {
    var l = ensureLog(id);
    if (kg == null || kg === "" || isNaN(kg)) delete l.segWeights[segIndex];
    else l.segWeights[segIndex] = Number(kg);
    scheduleSave();
    return l;
  }

  function setSetReps(id, setIndex, reps) {
    var l = ensureLog(id);
    if (reps == null || reps === "") delete l.setReps[setIndex];
    else l.setReps[setIndex] = reps;
    scheduleSave();
    return l;
  }

  function setAccessoryWeight(id, name, kg) {
    var l = ensureLog(id);
    if (kg == null || kg === "" || isNaN(kg)) delete l.accessoryWeights[name];
    else l.accessoryWeights[name] = Number(kg);
    scheduleSave();
    return l;
  }

  // Representative "session weight" for a main lift (the heaviest logged line).
  function mainWeight(l) {
    if (l && l.segWeights) {
      var vals = Object.keys(l.segWeights).map(function (k) { return Number(l.segWeights[k]); })
        .filter(function (n) { return !isNaN(n); });
      if (vals.length) return Math.max.apply(null, vals);
    }
    if (l && l.actualWeight != null && !isNaN(l.actualWeight)) return Number(l.actualWeight); // legacy
    return null;
  }

  // "5,5,4,3" from per-set reps (in set order).
  function repsSummary(l) {
    if (l && l.setReps) {
      var keys = Object.keys(l.setReps).map(Number).sort(function (a, b) { return a - b; });
      var arr = keys.map(function (k) { return l.setReps[k]; }).filter(function (v) { return v != null && v !== ""; });
      if (arr.length) return arr.join(",");
    }
    if (l && l.actualReps != null && l.actualReps !== "") return String(l.actualReps); // legacy
    return null;
  }

  function patchLog(id, patch) {
    var l = ensureLog(id);
    Object.assign(l, patch);
    scheduleSave();
    return l;
  }

  function setDone(id, done) {
    var l = ensureLog(id);
    l.done = !!done;
    l.completedAt = done ? todayISO() : null;
    scheduleSave();
    return l;
  }

  function toggleAccessory(id, name) {
    var l = ensureLog(id);
    if (!l.accessoriesDone) l.accessoriesDone = {};
    l.accessoriesDone[name] = !l.accessoriesDone[name];
    scheduleSave();
    return l;
  }

  // ---- progress ----
  function progress() {
    var total = 0, done = 0;
    var byPhase = {};
    P.phases.forEach(function (ph) { byPhase[ph.id] = { done: 0, total: ph.sessions }; });
    for (var w = 1; w <= 40; w++) {
      var ph = Calc.phaseOfWeek(w).id;
      ["A", "B", "C", "D", "E"].forEach(function (slot) {
        total++;
        var l = state.logs[sid(w, slot)];
        if (l && l.done) { done++; byPhase[ph].done++; }
      });
    }
    return { done: done, total: total, byPhase: byPhase };
  }

  // Week completion count (0..5)
  function weekDoneCount(week) {
    var n = 0;
    ["A", "B", "C", "D", "E"].forEach(function (slot) {
      var l = state.logs[sid(week, slot)];
      if (l && l.done) n++;
    });
    return n;
  }

  // ---- history: all completed sessions, newest first, grouped by week ----
  function completedByWeek() {
    var groups = {};
    Object.keys(state.logs).forEach(function (id) {
      var l = state.logs[id];
      if (!l || !l.done) return;
      var m = /^w(\d+)-([A-E])$/.exec(id);
      if (!m) return;
      var week = +m[1], slot = m[2];
      (groups[week] = groups[week] || []).push({ id: id, week: week, slot: slot, log: l });
    });
    var weeks = Object.keys(groups).map(Number).sort(function (a, b) { return b - a; });
    return weeks.map(function (w) {
      groups[w].sort(function (a, b) { return a.slot < b.slot ? -1 : 1; });
      return { week: w, items: groups[w] };
    });
  }

  // Series of logged actual weights for a lift, chronological. Uses completedAt when
  // available, else orders by week. Returns [{week, kg, reps, date}]
  function liftSeries(liftKey) {
    var pts = [];
    var slot = slotForLift(liftKey);
    if (!slot) return pts;
    for (var w = 1; w <= 40; w++) {
      var l = state.logs[sid(w, slot)];
      if (!l || !l.done) continue;
      var kg = mainWeight(l);
      if (kg != null && !isNaN(kg)) {
        pts.push({ week: w, kg: kg, reps: repsSummary(l), date: l.completedAt || null });
      }
    }
    return pts;
  }

  function slotForLift(liftKey) {
    return { squat: "A", bench: "B", deadlift: "D", pullup: "E" }[liftKey] || null;
  }

  // ---- export / import ----
  function exportJSON() {
    return JSON.stringify({
      app: "fitness-tracker",
      exportedAt: todayISO(),
      data: state
    }, null, 2);
  }

  function importJSON(text) {
    var obj = JSON.parse(text);
    var incoming = obj && obj.data ? obj.data : obj;
    if (!incoming || typeof incoming !== "object") throw new Error("Not a valid backup file.");
    state = migrate(incoming);
    persist();
    return state;
  }

  // Compact, human/AI-readable markdown for pasting into a Claude chat.
  function exportSummary() {
    var p = progress();
    var L = [];
    L.push("# Training Ledger — progress summary");
    L.push("_" + todayDate() + "_");
    L.push("");
    L.push("**Overall:** " + p.done + "/" + p.total + " sessions (" + (p.total ? Math.round(p.done / p.total * 100) : 0) + "%)");
    P.phases.forEach(function (ph) {
      var d = p.byPhase[ph.id];
      L.push("- " + ph.name + " — " + ph.subtitle + ": " + d.done + "/" + d.total);
    });
    L.push("");
    L.push("## Current 1RMs");
    P.meta.lifts.forEach(function (l) {
      L.push("- " + l.name + ": " + state.oneRepMaxes[l.key] + " kg");
    });
    L.push("");
    L.push("## Main-lift progression (top logged weight per week)");
    ["squat", "bench", "deadlift", "pullup"].forEach(function (key) {
      var s = liftSeries(key);
      var pre = Calc.LIFT_TYPE[key] === "addedload" ? "+" : "";
      if (!s.length) { L.push("- " + Calc.LIFT_NAME[key] + ": no data yet"); return; }
      L.push("- " + Calc.LIFT_NAME[key] + ": " + s.map(function (pt) {
        return "wk" + pt.week + " " + pre + pt.kg + "kg" + (pt.reps ? "×" + pt.reps : "");
      }).join(", "));
    });
    L.push("");
    L.push("## Most recent sessions");
    completedByWeek().slice(0, 5).forEach(function (g) {
      L.push("### Week " + g.week);
      g.items.forEach(function (it) {
        var tpl = P.templates[String(Calc.phaseOfWeek(g.week).id)][it.slot];
        var name = tpl.mainLift ? Calc.LIFT_NAME[tpl.mainLift] : tpl.name;
        var detail = "";
        if (tpl.mainLift) {
          var w = mainWeight(it.log), pre = Calc.LIFT_TYPE[tpl.mainLift] === "addedload" ? "+" : "";
          var reps = repsSummary(it.log);
          detail = (w != null ? pre + w + "kg" : "") + (reps ? " (" + reps + ")" : "");
        } else { detail = "conditioning"; }
        var note = it.log.notes ? ' — "' + it.log.notes + '"' : "";
        L.push("- " + it.slot + " " + name + (detail ? " " + detail : "") + note);
      });
    });
    return L.join("\n");
  }

  function resetAll() {
    state = defaults();
    persist();
    return state;
  }

  window.Store = {
    load: load, get: get, persist: persist,
    sid: sid, slotForLift: slotForLift,
    oneRepMaxes: oneRepMaxes, roundingKg: roundingKg, currentWeek: currentWeek, log: log,
    setCurrentWeek: setCurrentWeek, setRounding: setRounding, setOneRM: setOneRM,
    patchLog: patchLog, setDone: setDone, toggleAccessory: toggleAccessory, ensureLog: ensureLog,
    setSegWeight: setSegWeight, setSetReps: setSetReps, setAccessoryWeight: setAccessoryWeight,
    mainWeight: mainWeight, repsSummary: repsSummary,
    progress: progress, weekDoneCount: weekDoneCount,
    completedByWeek: completedByWeek, liftSeries: liftSeries,
    exportJSON: exportJSON, exportSummary: exportSummary, importJSON: importJSON, resetAll: resetAll
  };
})();
