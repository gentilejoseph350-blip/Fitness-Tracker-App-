/* app.js — router, views, and interaction. Vanilla, no build step. */
(function () {
  "use strict";

  var P = window.PROGRAMME;
  var Store = window.Store;
  var Calc = window.Calc;
  var Charts = window.Charts;

  var SLOTS = ["A", "B", "C", "D", "E"];
  var LIFT_ORDER = ["squat", "bench", "deadlift", "pullup"];

  var root = document.getElementById("app");

  // ---------- small utilities ----------
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function phaseById(id) { return P.phases.filter(function (p) { return p.id === id; })[0]; }
  function weekData(w) { return P.weeks[w - 1]; }
  function template(phaseId, slot) { return P.templates[String(phaseId)][slot]; }

  function mesoLabel(wk) {
    if (wk.phase === 1) return "Block " + wk.mesocycle.replace("M", "");
    return "Block " + wk.mesocycle;
  }

  var ICONS = {
    week: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M3.5 9h17M8 3v3M16 3v3"/></svg>',
    history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 5.5A8 8 0 1 1 3.2 12"/><path d="M3 5v4h4"/><path d="M12 8v4.4l3 1.8"/></svg>',
    charts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 4v16h16"/><path d="M7 15l3.5-4 3 2.5L20 7"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 7h12M6 12h12M6 17h12"/><circle cx="9" cy="7" r="2.1" fill="var(--bg)"/><circle cx="15" cy="12" r="2.1" fill="var(--bg)"/><circle cx="9" cy="17" r="2.1" fill="var(--bg)"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M5 12.5l4.2 4.2L19 6.5"/></svg>',
    chevL: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M15 5l-7 7 7 7"/></svg>',
    chevR: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M9 5l7 7-7 7"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 5l-7 7 7 7M4 12h16"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>'
  };

  // ---------- toast ----------
  var toastTimer;
  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  // ---------- scheme / target formatting ----------
  function segPart(seg) {
    var s = Calc.schemeText(seg);
    if (seg.pct != null) s += " @" + seg.pct + "%";
    return s;
  }
  function schemeSummary(t) {
    if (!t) return "";
    if (t.isTest) return t.note || "Test day";
    var parts = t.segments.map(segPart).filter(Boolean);
    return parts.join(" → ");
  }

  // ---------- Week (home) ----------
  function viewWeek() {
    var w = Store.currentWeek();
    var wk = weekData(w);
    var ph = phaseById(wk.phase);
    var prog = Store.progress();
    var pct = prog.total ? Math.round(prog.done / prog.total * 100) : 0;

    // progress hero
    var segBars = P.phases.map(function (p) {
      var d = prog.byPhase[p.id];
      var fill = d.total ? (d.done / d.total * 100) : 0;
      return '<div class="seg" style="flex:' + p.sessions + '">' +
        '<div class="seg-track"><div class="seg-fill" style="width:' + fill + '%"></div></div>' +
        '<div class="seg-meta"><span class="seg-name">' + esc(p.name) + '</span>' +
        '<span class="seg-count">' + d.done + '/' + d.total + '</span></div></div>';
    }).join("");

    var hero =
      '<section class="hero card">' +
        '<div class="hero-top">' +
          '<div><div class="hero-num"><span class="num">' + prog.done + '</span><span class="den">/ ' + prog.total + '</span></div>' +
          '<div class="hero-label">sessions logged · ' + pct + '%</div></div>' +
          '<div class="hero-badge">' + ICONS.bolt + '<span>40-week<br>programme</span></div>' +
        '</div>' +
        '<div class="segbar">' + segBars + '</div>' +
      '</section>';

    // week switcher
    var badges = "";
    if (wk.isDeload) badges += '<span class="badge deload">Deload</span>';
    if (wk.isTest) badges += '<span class="badge test">Retest 1RM</span>';
    var doneCount = Store.weekDoneCount(w);

    var switcher =
      '<section class="weeknav">' +
        '<button class="wbtn" data-action="week-prev" ' + (w <= 1 ? "disabled" : "") + ' aria-label="Previous week">' + ICONS.chevL + '</button>' +
        '<div class="wcenter">' +
          '<button class="wjump" data-action="week-jump"><span class="wlabel">Week</span> <span class="wnum">' + w + '</span></button>' +
          '<div class="wsub">' + esc(ph.name) + ' · ' + esc(wk.label) + '</div>' +
          '<div class="wbadges">' + badges + '<span class="week-progress">' + doneCount + '/5 done</span></div>' +
        '</div>' +
        '<button class="wbtn" data-action="week-next" ' + (w >= 40 ? "disabled" : "") + ' aria-label="Next week">' + ICONS.chevR + '</button>' +
      '</section>';

    var cards = SLOTS.map(function (slot) { return sessionCard(w, slot); }).join("");

    return '<div class="view view-week">' + hero + switcher +
      '<section class="cards">' + cards + '</section>' +
      '<p class="footnote">Tick sessions in any order — the counter tracks all 200 regardless of type.</p>' +
      '</div>';
  }

  function sessionCard(w, slot) {
    var wk = weekData(w);
    var tpl = template(wk.phase, slot);
    var id = Store.sid(w, slot);
    var lg = Store.log(id);
    var done = !!(lg && lg.done);
    var isCond = !tpl.mainLift;

    var cls = "session-card" + (done ? " done" : "") + (isCond ? " cond" : "");
    var head =
      '<div class="sc-head">' +
        '<span class="slot">' + slot + '</span>' +
        '<div class="sc-titles"><div class="sc-name">' + esc(tpl.name) + '</div>' +
        '<div class="sc-focus">' + esc(tpl.focus) + '</div></div>' +
        '<span class="sc-status">' + (done ? '<span class="chk">' + ICONS.check + '</span>' : '<span class="dot"></span>') + '</span>' +
      '</div>';

    var body;
    if (isCond) {
      var fmtName = tpl.conditioning.formats.length > 1
        ? ("Format " + ((lg && lg.format) || 1))
        : "Conditioning";
      body = '<div class="sc-body cond-body">' +
        '<div class="sc-lift">' + esc(fmtName) + '</div>' +
        '<div class="cond-desc">' + esc(tpl.conditioning.description) + '</div>' +
        '</div>';
    } else {
      var t = Calc.targetFor(w, tpl.mainLift, Store.oneRepMaxes(), Store.roundingKg());
      var h = t.headline;
      var big;
      if (h.kind === "test") {
        big = '<div class="sc-num test-num">TEST</div>';
      } else {
        big = '<div class="sc-num">' + esc(h.big) + (h.unit ? '<span class="unit">' + h.unit + '</span>' : "") + '</div>';
      }
      var loggedLine = "";
      if (done && lg) {
        var lw = Store.mainWeight(lg);
        if (lw != null) {
          var lwText = (t.lift.type === "addedload" ? "+" : "") + Calc.fmtKg(lw) + "kg";
          var lreps = Store.repsSummary(lg);
          loggedLine = '<div class="sc-logged">logged ' + esc(lwText) + (lreps ? " × " + esc(lreps) : "") + '</div>';
        }
      }
      body = '<div class="sc-body">' +
        '<div class="sc-lift">' + esc(t.lift.name) + '</div>' +
        big +
        '<div class="sc-scheme">' + esc(schemeSummary(t)) + '</div>' +
        loggedLine +
        '</div>';
    }

    return '<button class="' + cls + '" data-action="open" data-id="' + id + '">' + head + body +
      '<span class="sc-go">' + ICONS.chevR + '</span></button>';
  }

  // ---------- Session detail ----------
  function viewSession(id) {
    var m = /^w(\d+)-([A-E])$/.exec(id);
    if (!m) { location.hash = "#/week"; return ""; }
    var w = +m[1], slot = m[2];
    var wk = weekData(w);
    var ph = phaseById(wk.phase);
    var tpl = template(wk.phase, slot);
    var lg = Store.ensureLog(id);
    var isCond = !tpl.mainLift;
    var done = !!lg.done;

    var header =
      '<header class="detail-head">' +
        '<button class="iconbtn" data-action="back" aria-label="Back">' + ICONS.back + '</button>' +
        '<div class="dh-title"><div class="dh-week">Week ' + w + ' · ' + esc(ph.name) + '</div>' +
        '<div class="dh-name"><span class="slot small">' + slot + '</span>' + esc(tpl.name) + '</div></div>' +
      '</header>';

    var body;
    if (isCond) body = condDetail(id, tpl, lg);
    else body = liftDetail(id, w, tpl, lg);

    var acc = accessoriesBlock(id, tpl, lg, w);

    var cta = '<button class="cta ' + (done ? "cta-undo" : "cta-done") + '" data-action="toggle-done" data-id="' + id + '">' +
      (done ? "Mark not done" : '<span class="cta-chk">' + ICONS.check + '</span> Complete session') + '</button>';

    return '<div class="view view-session">' + header +
      '<div class="detail-scroll">' + body + acc +
      '<div class="notes-block card"><label class="fld-label" for="notes">Notes <span class="muted">— how it felt, RPE, anything worth remembering</span></label>' +
      '<textarea id="notes" class="notes" data-action="notes" data-id="' + id + '" rows="3" placeholder="e.g. felt strong, RPE 8, last set grindy…">' + esc(lg.notes || "") + '</textarea></div>' +
      '</div>' +
      '<div class="cta-bar">' + cta + '</div>' +
      '</div>';
  }

  function liftDetail(id, w, tpl, lg) {
    var wk = weekData(w);
    var t = Calc.targetFor(w, tpl.mainLift, Store.oneRepMaxes(), Store.roundingKg());
    var addedload = t.lift.type === "addedload";

    var badges = "";
    if (wk.isDeload) badges += '<span class="badge deload">Deload</span>';
    if (wk.isTest) badges += '<span class="badge test">Retest week</span>';
    if (t.computed) badges += '<span class="badge calc">auto from 1RM</span>';
    if (t.note && !t.isTest) badges += '<span class="badge note">' + esc(t.note) + '</span>';

    var panel;
    if (t.isTest) {
      panel =
        '<div class="target-panel test card">' +
          '<div class="tp-lift">' + esc(t.lift.name) + '</div>' +
          '<div class="tp-test">1RM TEST</div>' +
          '<p class="tp-testcopy">Work up to a new max, then bank it — it re-drives every calculated weight from here.</p>' +
          '<div class="testrow">' +
            '<div class="fld"><label class="fld-label">Tested ' + (addedload ? "added load" : "weight") + ' (kg)</label>' +
            '<input class="num-input" type="number" inputmode="decimal" step="0.5" data-action="actual-weight" data-id="' + id + '" value="' + (lg.actualWeight != null ? lg.actualWeight : "") + '" placeholder="0"></div>' +
            '<div class="fld"><label class="fld-label">Reps</label>' +
            '<input class="num-input" type="number" inputmode="numeric" data-action="actual-reps" data-id="' + id + '" value="' + (lg.actualReps != null ? lg.actualReps : "") + '" placeholder="1"></div>' +
          '</div>' +
          '<button class="set1rm" data-action="save-1rm" data-id="' + id + '" data-lift="' + t.lift.key + '">Save tested weight as new ' + esc(t.lift.name) + ' 1RM</button>' +
          '<div class="cur1rm">Current 1RM: <b>' + Calc.fmtKg(Store.oneRepMaxes()[t.lift.key]) + ' kg</b></div>' +
        '</div>';
      return '<div class="badges">' + badges + '</div>' + panel;
    }

    // headline + concise scheme
    var h = t.headline;
    var bignum = '<div class="tp-num">' + esc(h.big) + (h.unit ? '<span class="unit">' + h.unit + '</span>' : "") + '</div>';
    panel =
      '<div class="target-panel card">' +
        '<div class="tp-lift">' + esc(t.lift.name) + '</div>' +
        bignum +
        '<div class="tp-scheme">' + esc(schemeSummary(t)) + '</div>' +
      '</div>';

    // ---- per-set logging: a weight box per prescription line + a reps box per set ----
    var pst = Calc.perSetTargets(t);
    var segWeights = lg.segWeights || {};
    var setReps = lg.setReps || {};
    var setBlocks = pst.rows.map(function (r) {
      var wShown = segWeights[r.segIndex] != null ? segWeights[r.segIndex] : (r.kg != null ? r.kg : "");
      var wPlaceholder = r.kg != null ? Calc.fmtKg(r.kg) : (r.addedload ? "0" : "0");
      var segTitle = r.label === "top" ? "Top set" : r.label === "backoff" ? "Back-off" : "Working sets";
      var repBoxes = "";
      for (var i = 0; i < r.count; i++) {
        var gidx = r.start + i;
        var rv = setReps[gidx] != null ? setReps[gidx] : "";
        repBoxes += '<label class="repbox"><span class="repbox-n">' + (i + 1) + '</span>' +
          '<input class="rep-input" type="number" inputmode="numeric" min="0" aria-label="' + segTitle + ' set ' + (i + 1) + ' reps" data-action="set-reps" data-id="' + id + '" data-set="' + gidx + '" value="' + rv + '" placeholder="' + esc(r.reps) + '"></label>';
      }
      return '<div class="setseg">' +
        '<div class="setseg-top">' +
          '<div class="setseg-meta"><span class="setseg-title">' + segTitle + '</span>' +
          '<span class="setseg-scheme">' + esc(Calc.schemeText({ sets: r.count, reps: r.reps })) + (r.pct != null ? ' @' + r.pct + '%' : "") + (r.rangeText ? ' · ' + esc(r.rangeText) : "") + '</span></div>' +
          '<div class="setseg-wt">' + (r.addedload ? '<span class="wpfx">BW +</span>' : "") +
            '<input class="w-input" type="number" inputmode="decimal" step="0.5" min="0" aria-label="' + segTitle + ' weight (kg)" data-action="seg-weight" data-id="' + id + '" data-seg="' + r.segIndex + '" value="' + (wShown === "" ? "" : Calc.fmtKg(wShown)) + '" placeholder="' + wPlaceholder + '"><span class="wunit">kg</span></div>' +
        '</div>' +
        '<div class="reprow"><span class="reprow-label">reps done</span><div class="repboxes">' + repBoxes + '</div></div>' +
      '</div>';
    }).join("");

    var form =
      '<div class="log-form card">' +
        '<div class="lf-title">Log your sets <span class="muted">— reps hit at each set. Weights pre-filled from target; adjust if you used something else. Never changes your 1RM.</span></div>' +
        setBlocks +
      '</div>';

    return '<div class="badges">' + badges + '</div>' + panel + form;
  }

  function condDetail(id, tpl, lg) {
    var c = tpl.conditioning;
    var toggle = "";
    if (c.formats.length > 1) {
      toggle = '<div class="fmt-toggle">' + c.formats.map(function (f, i) {
        var n = i + 1, active = ((lg.format || 1) === n);
        return '<button class="fmt' + (active ? " active" : "") + '" data-action="set-format" data-id="' + id + '" data-fmt="' + n + '">Format ' + n + '</button>';
      }).join("") + '</div>';
    }
    var list = c.formats.map(function (f, i) {
      var n = i + 1, active = c.formats.length === 1 || ((lg.format || 1) === n);
      return '<div class="fmt-desc' + (active ? " active" : "") + '">' + (c.formats.length > 1 ? '<span class="fmt-n">F' + n + '</span> ' : "") + esc(f) + '</div>';
    }).join("");

    return '<div class="badges"><span class="badge cond">Conditioning · no main lift</span></div>' +
      '<div class="target-panel cond card">' +
        '<div class="tp-lift">Athletic Conditioning</div>' +
        '<div class="cond-big">' + esc(c.description) + '</div>' +
        toggle + '<div class="fmt-list">' + list + '</div>' +
      '</div>';
  }

  function accessoriesBlock(id, tpl, lg, week) {
    if (!tpl.accessories || !tpl.accessories.length) return "";
    var done = lg.accessoriesDone || {};
    var accW = lg.accessoryWeights || {};
    var rows = tpl.accessories.map(function (a) {
      var checked = !!done[a.name];
      var est = Calc.accessoryEstimate(a.name, week, Store.oneRepMaxes(), Store.roundingKg());
      var estText = "", wCell;
      if (est.kind === "weight") {
        estText = ' · <span class="acc-est">~' + Calc.fmtKg(est.kg) + 'kg' + (est.perHand ? '/hand' : '') + '</span>';
        var ov = accW[a.name];
        wCell = '<div class="acc-wt"><input class="accw-input" type="number" inputmode="decimal" step="0.5" min="0" aria-label="' + esc(a.name) + ' weight (kg)" data-action="acc-weight" data-id="' + id + '" data-name="' + esc(a.name) + '" value="' + (ov != null ? Calc.fmtKg(ov) : "") + '" placeholder="' + Calc.fmtKg(est.kg) + '"><span class="accw-unit">kg</span></div>';
      } else {
        estText = ' · <span class="acc-est">' + (est.kind === "bw" ? "bodyweight" : "explosive") + '</span>';
        wCell = '<span class="acc-kindtag">' + (est.kind === "bw" ? "BW" : "◇") + '</span>';
      }
      return '<div class="acc-row' + (checked ? " checked" : "") + '">' +
        '<button class="acc-tick" data-action="acc" data-id="' + id + '" data-name="' + esc(a.name) + '" aria-label="Toggle ' + esc(a.name) + '"><span class="acc-box">' + (checked ? ICONS.check : "") + '</span></button>' +
        '<div class="acc-main"><span class="acc-name">' + esc(a.name) + '</span>' +
        '<span class="acc-scheme">' + esc(a.scheme) + estText + '</span></div>' +
        wCell +
        '</div>';
    }).join("");
    return '<div class="acc-block card"><div class="acc-title">Accessories <span class="muted">— tick when done · weights are estimates, adjust to what you use</span></div>' + rows + '</div>';
  }

  // ---------- History ----------
  function viewHistory() {
    var groups = Store.completedByWeek();
    var head = '<header class="page-head"><h1>History</h1><p class="page-sub">Everything you\'ve logged, newest week first.</p></header>';
    if (!groups.length) {
      return '<div class="view view-history">' + head +
        '<div class="empty card"><div class="empty-big">No sessions logged yet</div>' +
        '<p>Complete a session on the Week screen and it\'ll show up here with your weights and notes.</p></div></div>';
    }
    var body = groups.map(function (g) {
      var wk = weekData(g.week);
      var ph = phaseById(wk.phase);
      var items = g.items.map(function (it) {
        var tpl = template(wk.phase, it.slot);
        var lg = it.log;
        var isCond = !tpl.mainLift;
        var right = "";
        if (!isCond) {
          var addedload = Calc.LIFT_TYPE[tpl.mainLift] === "addedload";
          var w = Store.mainWeight(lg);
          var reps = Store.repsSummary(lg);
          if (w != null) {
            right = '<span class="hist-wt">' + (addedload ? "BW +" : "") + Calc.fmtKg(w) + 'kg' +
              (reps ? '<span class="hist-reps">' + esc(reps) + '</span>' : "") + '</span>';
          } else {
            right = '<span class="hist-wt cond">Done</span>';
          }
        } else {
          right = '<span class="hist-wt cond">' + (tpl.conditioning.formats.length > 1 ? "Format " + (lg.format || 1) : "Done") + '</span>';
        }
        var notes = lg.notes ? '<div class="hist-notes">' + esc(lg.notes) + '</div>' : "";
        return '<div class="hist-item"><span class="slot tiny">' + it.slot + '</span>' +
          '<div class="hist-mid"><div class="hist-name">' + esc(tpl.mainLift ? Calc.LIFT_NAME[tpl.mainLift] : tpl.name) + '</div>' +
          '<div class="hist-sub">' + esc(tpl.name) + '</div>' + notes + '</div>' + right + '</div>';
      }).join("");
      return '<section class="hist-week"><div class="hist-week-head"><span class="hw-num">Week ' + g.week + '</span>' +
        '<span class="hw-ph">' + esc(ph.name) + ' · ' + esc(wk.label) + '</span></div>' + items + '</section>';
    }).join("");
    return '<div class="view view-history">' + head + body + '</div>';
  }

  // ---------- Charts ----------
  function viewCharts() {
    var head = '<header class="page-head"><h1>Progress</h1><p class="page-sub">Actual logged weights over the weeks.</p></header>';
    var colors = { squat: "#5B9CFF", bench: "#FFB020", deadlift: "#FF6B6B", pullup: "#46D08A" };
    var blocks = LIFT_ORDER.map(function (key) {
      var series = Store.liftSeries(key);
      var addedload = Calc.LIFT_TYPE[key] === "addedload";
      var chart = Charts.lineChart(series, {
        color: colors[key], liftName: Calc.LIFT_NAME[key],
        prefix: addedload ? "+" : "", unit: "kg"
      });
      var latest = series.length ? ((addedload ? "BW +" : "") + Calc.fmtKg(series[series.length - 1].kg) + " kg") : "—";
      var best = series.length ? Math.max.apply(null, series.map(function (p) { return p.kg; })) : null;
      var meta = series.length
        ? '<span class="cl-latest">latest ' + esc(latest) + '</span><span class="cl-best">best ' + (addedload ? "+" : "") + Calc.fmtKg(best) + '</span>'
        : '<span class="cl-latest muted">no data</span>';
      return '<section class="chart-card card"><div class="chart-head">' +
        '<span class="chart-dot" style="background:' + colors[key] + '"></span>' +
        '<span class="chart-name">' + esc(Calc.LIFT_NAME[key]) + '</span>' +
        '<span class="chart-meta">' + meta + '</span></div>' + chart + '</section>';
    }).join("");
    return '<div class="view view-charts">' + head + blocks + '</div>';
  }

  // ---------- Settings ----------
  function storageBlock() {
    var d = Durable.diagnostics();
    var healthy = Store.isHealthy();
    var last = Store.lastSaved();
    var lastText = last ? new Date(last).toLocaleString() : "not yet";
    var installed = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches;

    var rows = "";
    if (!healthy) {
      rows += '<div class="hint danger-hint">Saved data exists but couldn\'t be read, so saving is paused to avoid overwriting it. Import your last backup to recover.</div>';
    } else if (!d.writable) {
      rows += '<div class="hint danger-hint">This browser is blocking storage (private mode, or an in-app browser). Nothing you log here will be kept — open the site in Safari or Chrome directly.</div>';
    } else {
      rows += '<div class="stat-row"><span class="stat-k">Last saved</span><span class="stat-v ok">' + esc(lastText) + '</span></div>';
    }
    rows += '<div class="stat-row"><span class="stat-k">Backup copy</span><span class="stat-v ' + (d.hasBackup ? "ok" : "warn") + '">' + (d.hasBackup ? "yes" : "none yet") + '</span></div>';
    rows += '<div class="stat-row"><span class="stat-k">Offline database</span><span class="stat-v ' + (d.idb ? "ok" : "warn") + '">' + (d.idb ? "yes" : "unavailable") + '</span></div>';
    rows += '<div class="stat-row"><span class="stat-k">Protected storage</span><span class="stat-v" id="persist-state">checking…</span></div>';
    rows += '<div class="stat-row"><span class="stat-k">Installed to home screen</span><span class="stat-v ' + (installed ? "ok" : "warn") + '">' + (installed ? "yes" : "no") + '</span></div>';

    var tip = installed ? "" :
      '<p class="hint">Add this to your home screen (Share → Add to Home Screen). Installed apps get protected storage, so your log survives long gaps between sessions.</p>';

    return '<div class="setting-block card"><div class="sb-title">Data health</div>' + rows + tip + '</div>';
  }

  function viewSettings() {
    var orm = Store.oneRepMaxes();
    var placeholders = Store.get().settings.placeholdersSet;
    var head = '<header class="page-head"><h1>Settings</h1></header>';

    var ph = placeholders ? '<div class="hint warn">These are starting placeholders — set your real tested 1RMs. Phase 1 uses fixed kg so it works either way; Phase 2–3 calculate from these.</div>' : "";

    var ormRows = LIFT_ORDER.map(function (key) {
      var label = key === "pullup" ? "Pull-up <span class=\"muted\">(added load)</span>" : esc(Calc.LIFT_NAME[key]);
      return '<div class="orm-row"><label class="orm-name">' + label + '</label>' +
        '<div class="orm-input"><input class="num-input" type="number" inputmode="decimal" step="0.5" data-action="orm-draft" data-lift="' + key + '" value="' + Calc.fmtKg(orm[key]) + '"><span class="kg">kg</span></div></div>';
    }).join("");

    var round = Store.roundingKg();
    var roundOpts = [2.5, 1.25, 5].map(function (v) {
      return '<button class="roundopt' + (round === v ? " active" : "") + '" data-action="round" data-val="' + v + '">' + v + ' kg</button>';
    }).join("");

    // 1RM history (recent)
    var hist = Store.get().oneRepMaxHistory.slice().reverse().filter(function (h) { return h.source !== "placeholder"; }).slice(0, 8);
    var histBlock = hist.length ? '<div class="setting-block card"><div class="sb-title">Recent 1RM updates</div>' +
      hist.map(function (h) { return '<div class="hist-1rm"><span>' + esc(Calc.LIFT_NAME[h.lift]) + '</span><span class="mono">' + Calc.fmtKg(h.kg) + ' kg</span><span class="muted">' + esc(h.date) + '</span></div>'; }).join("") + '</div>' : "";

    return '<div class="view view-settings">' + head +
      storageBlock() +
      '<div class="setting-block card"><div class="sb-title">Your 1RMs</div>' + ph + ormRows +
        '<button class="save-orms" data-action="save-orms">Save 1RMs</button>' +
        '<p class="hint">Edit the numbers, then tap Save. Saved values persist on this device and drive every Phase 2–3 calculation.</p></div>' +
      '<div class="setting-block card"><div class="sb-title">Rounding <span class="muted">— auto-calculated weights snap to</span></div><div class="roundopts">' + roundOpts + '</div></div>' +
      '<div class="setting-block card"><div class="sb-title">Jump to week</div>' +
        '<div class="orm-input"><input class="num-input" type="number" min="1" max="40" inputmode="numeric" data-action="set-week" value="' + Store.currentWeek() + '"><span class="kg">/ 40</span></div></div>' +
      histBlock +
      '<div class="setting-block card"><div class="sb-title">Backup &amp; share</div>' +
        '<div class="btn-row">' +
          '<button class="btn accent-btn" data-action="copy-summary">Copy progress for Claude</button>' +
        '</div>' +
        '<div class="btn-row">' +
          '<button class="btn" data-action="export">Export JSON</button>' +
          '<button class="btn" data-action="copy-json">Copy JSON</button>' +
        '</div>' +
        '<div class="btn-row">' +
          '<button class="btn" data-action="import-pick">Import from file</button>' +
          '<button class="btn" data-action="import-paste">Paste backup</button>' +
        '</div>' +
        '<input id="import-file" type="file" accept="application/json,.json" hidden>' +
        '<p class="hint">Everything lives on this device. “Copy progress for Claude” puts a readable summary on your clipboard to paste into a chat for insights. Export / Copy JSON is your full backup — keep one somewhere safe (email it to yourself) so you can always restore.</p></div>' +
      '<div class="setting-block card danger-block"><div class="sb-title">Reset</div>' +
        '<button class="btn danger" data-action="reset">Erase all my data</button>' +
        '<p class="hint">Clears logs, 1RMs and settings on this device. Can\'t be undone.</p></div>' +
      '<p class="version">Training Ledger · 200-session programme · v1</p>' +
      '</div>';
  }

  // ---------- tab bar ----------
  function tabBar(active) {
    var tabs = [
      { id: "week", label: "Week", hash: "#/week" },
      { id: "history", label: "History", hash: "#/history" },
      { id: "charts", label: "Progress", hash: "#/charts" },
      { id: "settings", label: "Settings", hash: "#/settings" }
    ];
    return '<nav class="tabbar">' + tabs.map(function (t) {
      return '<a class="tab' + (active === t.id ? " active" : "") + '" href="' + t.hash + '">' +
        '<span class="tab-ic">' + ICONS[t.id] + '</span><span class="tab-lab">' + t.label + '</span></a>';
    }).join("") + '</nav>';
  }

  // ---------- router ----------
  function parseHash() {
    var h = location.hash.replace(/^#\/?/, "");
    var parts = h.split("/");
    return { name: parts[0] || "week", arg: parts[1] || "" };
  }

  function render() {
    var r = parseHash();
    var content, active = r.name, showTabs = true;
    switch (r.name) {
      case "session": content = viewSession(r.arg); active = "week"; showTabs = false; break;
      case "history": content = viewHistory(); break;
      case "charts": content = viewCharts(); break;
      case "settings": content = viewSettings(); break;
      case "week":
      default: content = viewWeek(); active = "week"; break;
    }
    root.innerHTML = content + (showTabs ? tabBar(active) : "");
    root.classList.toggle("has-tabs", showTabs);
    // scroll top of a view (but keep session detail scroll independent)
    window.scrollTo(0, 0);

    // "Protected storage" is an async query — fill it in once it resolves.
    var persistEl = document.getElementById("persist-state");
    if (persistEl) {
      Durable.isPersisted().then(function (p) {
        var el = document.getElementById("persist-state");
        if (!el) return;
        el.textContent = p ? "granted" : "not granted";
        el.className = "stat-v " + (p ? "ok" : "warn");
      });
    }
  }

  // ---------- week jump prompt ----------
  function weekJump() {
    var cur = Store.currentWeek();
    var v = prompt("Go to week (1–40):", cur);
    if (v == null) return;
    var n = parseInt(v, 10);
    if (!isNaN(n)) { Store.setCurrentWeek(n); render(); }
  }

  // ---------- event delegation ----------
  root.addEventListener("click", function (e) {
    var el = e.target.closest("[data-action]");
    if (!el) return;
    var action = el.getAttribute("data-action");
    var id = el.getAttribute("data-id");

    switch (action) {
      case "week-prev": Store.setCurrentWeek(Store.currentWeek() - 1); render(); break;
      case "week-next": Store.setCurrentWeek(Store.currentWeek() + 1); render(); break;
      case "week-jump": weekJump(); break;
      case "open": location.hash = "#/session/" + id; break;
      case "back": history.length > 1 ? history.back() : (location.hash = "#/week"); break;
      case "toggle-done": {
        var lg = Store.log(id);
        var willDo = !(lg && lg.done);
        if (willDo) {
          var mm = /^w(\d+)-([A-E])$/.exec(id);
          if (mm) {
            var w = +mm[1], slot = mm[2], wk = weekData(w), tpl = template(wk.phase, slot);
            if (tpl.mainLift) {
              var t = Calc.targetFor(w, tpl.mainLift, Store.oneRepMaxes(), Store.roundingKg());
              var cur = Store.ensureLog(id);
              // pre-fill any un-entered set weights with the target so charts/history have data
              Calc.perSetTargets(t).rows.forEach(function (r) {
                if (r.kg != null && cur.segWeights[r.segIndex] == null) Store.setSegWeight(id, r.segIndex, r.kg);
              });
            }
          }
        }
        Store.setDone(id, willDo);
        if (willDo) { toast("Session complete 💪"); location.hash = "#/week"; }
        else render();
        break;
      }
      case "acc": {
        Store.toggleAccessory(id, el.getAttribute("data-name"));
        var row = el.closest(".acc-row");
        if (row) {
          row.classList.toggle("checked");
          var box = row.querySelector(".acc-box");
          if (box) box.innerHTML = row.classList.contains("checked") ? ICONS.check : "";
        }
        break;
      }
      case "set-format": Store.patchLog(id, { format: +el.getAttribute("data-fmt") }); render(); break;
      case "save-orms": {
        LIFT_ORDER.forEach(function (key) {
          var inp = root.querySelector('input[data-action="orm-draft"][data-lift="' + key + '"]');
          if (inp) { var v = Number(inp.value); if (!isNaN(v) && v > 0) Store.setOneRM(key, v, "manual"); }
        });
        toast("1RMs saved");
        render();
        break;
      }
      case "copy-json": copyText(Store.exportJSON(), "Backup JSON copied"); break;
      case "copy-summary": copyText(Store.exportSummary(), "Progress copied — paste into Claude"); break;
      case "import-paste": {
        var pasted = prompt("Paste your backup JSON here to restore it:");
        if (pasted == null || !pasted.trim()) break;
        try {
          Store.importJSON(pasted);
          toast("Backup restored");
          location.hash = "#/week";
          render();
        } catch (err) { alert("Couldn't restore that: " + err.message); }
        break;
      }
      case "save-1rm": {
        var lift = el.getAttribute("data-lift");
        var input2 = root.querySelector('input[data-action="actual-weight"][data-id="' + id + '"]');
        var kg = input2 ? Number(input2.value) : NaN;
        if (isNaN(kg) || kg <= 0) { toast("Enter a tested weight first"); break; }
        Store.setOneRM(lift, kg, "retest");
        toast(Calc.LIFT_NAME[lift] + " 1RM set to " + Calc.fmtKg(kg) + " kg");
        render();
        break;
      }
      case "round": Store.setRounding(Number(el.getAttribute("data-val"))); render(); break;
      case "export": doExport(); break;
      case "import-pick": { var f = document.getElementById("import-file"); if (f) f.click(); break; }
      case "reset":
        if (confirm("Erase ALL your logs, 1RMs and settings on this device? This can't be undone.")) {
          Store.resetAll();          // writes a fresh state ahead of the mirror's revision
          toast("All data reset"); location.hash = "#/week"; render();
        }
        break;
    }
  });

  root.addEventListener("input", function (e) {
    var el = e.target.closest("[data-action]");
    if (!el) return;
    var action = el.getAttribute("data-action");
    var id = el.getAttribute("data-id");
    if (action === "actual-weight") {
      var v = el.value === "" ? null : Number(el.value);
      Store.patchLog(id, { actualWeight: (v == null || isNaN(v)) ? null : v });
    } else if (action === "actual-reps") {
      Store.patchLog(id, { actualReps: el.value === "" ? null : el.value });
    } else if (action === "seg-weight") {
      Store.setSegWeight(id, el.getAttribute("data-seg"), el.value);
    } else if (action === "set-reps") {
      Store.setSetReps(id, el.getAttribute("data-set"), el.value);
    } else if (action === "acc-weight") {
      Store.setAccessoryWeight(id, el.getAttribute("data-name"), el.value);
    } else if (action === "notes") {
      Store.patchLog(id, { notes: el.value }, true);   // deferred: coalesce keystrokes
    } else if (action === "set-week") {
      var n = parseInt(el.value, 10);
      if (!isNaN(n)) Store.setCurrentWeek(n);
    }
    // note: "orm-draft" inputs are intentionally NOT saved on input — they commit via Save 1RMs
  });

  root.addEventListener("change", function (e) {
    if (e.target.id === "import-file" && e.target.files && e.target.files[0]) {
      var reader = new FileReader();
      reader.onload = function () {
        try { Store.importJSON(reader.result); toast("Backup imported"); location.hash = "#/week"; render(); }
        catch (err) { alert("Couldn't import that file: " + err.message); }
      };
      reader.readAsText(e.target.files[0]);
    }
  });

  function doExport() {
    var data = Store.exportJSON();
    try {
      var blob = new Blob([data], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "training-ledger-backup-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      toast("Backup downloaded");
    } catch (e) {
      // some in-app / iOS browsers block downloads — fall back to clipboard
      copyText(data, "Download blocked — JSON copied to clipboard instead");
    }
  }

  // Clipboard with graceful fallbacks (execCommand, then a manual prompt).
  function copyText(text, okMsg) {
    function legacy() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text; ta.setAttribute("readonly", "");
        ta.style.position = "fixed"; ta.style.top = "-1000px";
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) { toast(okMsg); return; }
      } catch (e) {}
      window.prompt("Copy this text (⌘/Ctrl+C):", text);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, legacy);
    } else { legacy(); }
  }

  // ---------- boot ----------
  window.addEventListener("hashchange", render);
  Store.load();
  if (!location.hash) location.hash = "#/week";
  render();

  /* Flush any in-flight write the moment the app is backgrounded, hidden or closed.
     On mobile a page can be frozen or killed without warning, and `pagehide` /
     `visibilitychange` are the only events reliably delivered — `beforeunload` is not
     fired on iOS. This is what makes "tick complete, lock phone" safe. */
  function flushNow() { try { Store.flush(); } catch (e) {} }
  window.addEventListener("pagehide", flushNow);
  window.addEventListener("beforeunload", flushNow);
  window.addEventListener("freeze", flushNow);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") flushNow();
  });

  /* Ask the browser to keep this data. Without it, iOS Safari's tracking prevention
     clears script-writable storage after ~7 days of not visiting the site, and any
     browser may evict under storage pressure. Installing to the home screen makes the
     grant far more likely, which is why the UI nudges toward that. */
  Durable.requestPersist().then(function (granted) {
    if (granted && location.hash.indexOf("settings") !== -1) render();
  });

  /* Recover from the IndexedDB mirror if localStorage was cleared out from under us. */
  Store.reconcile(function (recovered) {
    if (recovered) { toast("Restored your data from backup storage"); render(); }
  });

  // Warn loudly rather than letting the user log into a void.
  if (!Store.isHealthy()) {
    setTimeout(function () { toast("Couldn't read saved data — saving is paused, check Settings"); }, 600);
  } else if (!Durable.diagnostics().writable) {
    setTimeout(function () { toast("This browser is blocking storage — progress won't save"); }, 600);
  }

  // register service worker (only over http/https)
  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    navigator.serviceWorker.register("service-worker.js").catch(function () {});
  }
})();
