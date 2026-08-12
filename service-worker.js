/* service-worker.js — offline app shell.

   Strategy matters here: the app shell (HTML/CSS/JS) is served NETWORK-FIRST so that
   fixes actually reach an installed phone as soon as it has signal, falling back to
   cache when offline. Immutable assets (fonts, icons) stay cache-first for speed.

   A purely cache-first worker can pin a device to an old build indefinitely, which is
   exactly the wrong failure mode for a bug fix. Bump CACHE on any asset change. */
const CACHE = "training-ledger-v3";

const SHELL = [
  "./",
  "./index.html",
  "./css/styles.css",
  "./js/programme.js",
  "./js/storage.js",
  "./js/calc.js",
  "./js/store.js",
  "./js/charts.js",
  "./js/app.js",
  "./manifest.webmanifest"
];

const IMMUTABLE = [
  "./fonts/anton-400.woff2",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.concat(IMMUTABLE)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isImmutable(url) {
  return /\.(woff2|png|svg|jpg|jpeg|ico)$/i.test(url.pathname);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // let cross-origin go to the network

  // Immutable assets: cache-first.
  if (isImmutable(url)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }))
    );
    return;
  }

  // App shell + everything else: network-first, fall back to cache when offline.
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => hit || caches.match("./index.html"))
      )
  );
});
