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
      state.logs[id] = { done: false, actualWeight: null, actualReps: null, notes: "", accessoriesDone: {}, format: 1 };
    }
    return state.logs[id];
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
    for (var w = 1; w <= 40; w++) {
      var phaseId = Calc.phaseOfWeek(w).id;
      var slot = slotForLift(liftKey);
      if (!slot) continue;
      var l = state.logs[sid(w, slot)];
      if (l && l.done && l.actualWeight != null && !isNaN(l.actualWeight)) {
        pts.push({ week: w, kg: Number(l.actualWeight), reps: l.actualReps, date: l.completedAt || null });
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
    progress: progress, weekDoneCount: weekDoneCount,
    completedByWeek: completedByWeek, liftSeries: liftSeries,
    exportJSON: exportJSON, importJSON: importJSON, resetAll: resetAll
  };
})();
