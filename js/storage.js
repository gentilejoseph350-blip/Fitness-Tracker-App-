/* storage.js — durable persistence layer.

   Your training log must survive app closes, phone restarts, and weeks away, so this
   deliberately does not trust any single storage mechanism:

     1. localStorage PRIMARY  — synchronous, written immediately on every change.
     2. localStorage BACKUP   — second key, so a torn/failed write can't lose everything.
     3. IndexedDB MIRROR      — survives some evictions localStorage doesn't, and is the
                                more durable store on iOS when the app is installed.

   Every record is stamped with a monotonic `rev` + `updatedAt`. On boot we read all
   backends and adopt whichever is furthest ahead, then heal the others. Nothing here
   ever destroys existing data on a read error — bad payloads are quarantined instead. */
(function () {
  "use strict";

  var K_PRIMARY = "ftrack.v1";
  var K_BACKUP  = "ftrack.v1.bak";
  var K_QUARANTINE = "ftrack.v1.corrupt";
  var IDB_NAME = "training-ledger";
  var IDB_STORE = "state";
  var IDB_KEY = "current";

  var lastError = null;
  var idbReady = null;

  // ---------- helpers ----------
  function parse(raw) {
    if (!raw) return null;
    var o = JSON.parse(raw);
    return (o && typeof o === "object") ? o : null;
  }

  function revOf(s) {
    if (!s) return -1;
    var r = Number(s.rev);
    return isNaN(r) ? 0 : r;
  }
  function timeOf(s) {
    if (!s || !s.updatedAt) return 0;
    var t = Date.parse(s.updatedAt);
    return isNaN(t) ? 0 : t;
  }
  function weightOf(s) {
    // tie-breaker: prefer the record carrying more actual work
    if (!s || !s.logs) return 0;
    var n = 0;
    for (var k in s.logs) if (Object.prototype.hasOwnProperty.call(s.logs, k)) {
      n++;
      if (s.logs[k] && s.logs[k].done) n += 2;
    }
    return n;
  }

  /* Which of two states is further ahead? Returns the winner (never null unless both are). */
  function best(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    if (revOf(a) !== revOf(b)) return revOf(a) > revOf(b) ? a : b;
    if (timeOf(a) !== timeOf(b)) return timeOf(a) > timeOf(b) ? a : b;
    return weightOf(a) >= weightOf(b) ? a : b;
  }

  // ---------- localStorage ----------
  function lsGet(key) {
    try { return parse(localStorage.getItem(key)); }
    catch (e) {
      // Quarantine rather than discard — never silently destroy a user's history.
      try {
        var raw = localStorage.getItem(key);
        if (raw) localStorage.setItem(K_QUARANTINE + "." + Date.now(), raw);
      } catch (e2) {}
      lastError = "Could not read " + key + ": " + e.message;
      return null;
    }
  }

  function lsSet(key, json) {
    try { localStorage.setItem(key, json); return true; }
    catch (e) { lastError = "Save failed (" + key + "): " + e.message; return false; }
  }

  /* Synchronous read of the best localStorage copy. Used on boot so the first paint
     already has your data — no async gap where the UI could look empty. */
  function readSync() {
    var a = lsGet(K_PRIMARY);
    var b = lsGet(K_BACKUP);
    return best(a, b);
  }

  // ---------- IndexedDB ----------
  function openIDB() {
    if (idbReady) return idbReady;
    idbReady = new Promise(function (resolve) {
      try {
        if (!window.indexedDB) return resolve(null);
        var req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
        req.onblocked = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
    return idbReady;
  }

  function idbRead() {
    return openIDB().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, "readonly");
          var req = tx.objectStore(IDB_STORE).get(IDB_KEY);
          req.onsuccess = function () {
            var v = req.result;
            if (!v) return resolve(null);
            resolve(typeof v === "string" ? parse(v) : v);
          };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    }).catch(function () { return null; });
  }

  function idbWrite(stateObj) {
    return openIDB().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).put(stateObj, IDB_KEY);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    }).catch(function () { return false; });
  }

  // ---------- public write ----------
  /* Immediate, synchronous-where-it-counts write. localStorage (both keys) lands before
     this returns, so a phone lock or app switch straight after cannot lose the change.
     The IndexedDB mirror is fired off in parallel and is allowed to settle late. */
  function write(stateObj) {
    var json;
    try { json = JSON.stringify(stateObj); }
    catch (e) { lastError = "Could not serialise state: " + e.message; return false; }

    var okPrimary = lsSet(K_PRIMARY, json);
    var okBackup = lsSet(K_BACKUP, json);

    // Mirror asynchronously; failures here are non-fatal because localStorage already has it.
    try { idbWrite(stateObj); } catch (e) {}

    return okPrimary || okBackup;
  }

  /* Read the IndexedDB copy and hand back whichever of {sync, idb} is further ahead.
     Lets boot stay synchronous while still recovering data localStorage may have lost. */
  function reconcile(syncState) {
    return idbRead().then(function (idbState) {
      if (!idbState) {
        // IDB empty (first run, or it was cleared) — seed it from what we have.
        if (syncState) { try { idbWrite(syncState); } catch (e) {} }
        return { state: syncState, recovered: false };
      }
      var winner = best(syncState, idbState);
      var recovered = winner === idbState && revOf(idbState) > revOf(syncState);
      if (recovered) {
        // localStorage was wiped/stale — heal it from the mirror.
        try { write(idbState); } catch (e) {}
      }
      return { state: winner, recovered: recovered };
    }).catch(function () { return { state: syncState, recovered: false }; });
  }

  // ---------- durability / diagnostics ----------
  function requestPersist() {
    try {
      if (navigator.storage && navigator.storage.persist) return navigator.storage.persist();
    } catch (e) {}
    return Promise.resolve(false);
  }

  function isPersisted() {
    try {
      if (navigator.storage && navigator.storage.persisted) return navigator.storage.persisted();
    } catch (e) {}
    return Promise.resolve(false);
  }

  function estimate() {
    try {
      if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate();
    } catch (e) {}
    return Promise.resolve(null);
  }

  /* Is storage actually writable? Private/locked-down browsers can throw or silently
     drop writes — worth surfacing rather than letting the user log into a void. */
  function probe() {
    try {
      var t = "ftrack.probe";
      localStorage.setItem(t, "1");
      var ok = localStorage.getItem(t) === "1";
      localStorage.removeItem(t);
      return ok;
    } catch (e) { return false; }
  }

  function diagnostics() {
    var out = {
      writable: probe(),
      hasPrimary: false,
      hasBackup: false,
      lastError: lastError,
      idb: !!window.indexedDB
    };
    try { out.hasPrimary = !!localStorage.getItem(K_PRIMARY); } catch (e) {}
    try { out.hasBackup = !!localStorage.getItem(K_BACKUP); } catch (e) {}
    return out;
  }

  function clearAll() {
    try { localStorage.removeItem(K_PRIMARY); } catch (e) {}
    try { localStorage.removeItem(K_BACKUP); } catch (e) {}
    return openIDB().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(IDB_KEY);
      } catch (e) {}
    }).catch(function () {});
  }

  window.Durable = {
    readSync: readSync,
    reconcile: reconcile,
    write: write,
    requestPersist: requestPersist,
    isPersisted: isPersisted,
    estimate: estimate,
    diagnostics: diagnostics,
    clearAll: clearAll,
    best: best,
    KEYS: { primary: K_PRIMARY, backup: K_BACKUP }
  };
})();
