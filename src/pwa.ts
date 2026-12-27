/* pwa.ts — service worker registration and safe updates.

   After a redeploy, the phone must pick up the new version (no stuck old builds):
   - The worker file (sw.js) and index.html are served with "no-cache" (vercel.json), so
     the phone always asks the server whether there's a new version.
   - We check for an update when the app opens and whenever it comes back to the screen.
   - When a new version is ready we switch to it straight away, UNLESS you're in the middle
     of something a reload would lose: a save on its way, an open form, a rest timer.
     Entries waiting for signal are safe on the phone, so they don't hold an update up.
   - Every build has a version label (commit id + build time) shown in Settings → About. */
import { registerSW } from "virtual:pwa-register";
import { phoneStorageWorks, queue } from "./data/store";
import * as Rest from "./lib/rest";

let registration: ServiceWorkerRegistration | undefined;
let updateSW: ((reload?: boolean) => Promise<void>) | null = null;
let waiting = false;
const listeners = new Set<() => void>();
function emit() { listeners.forEach((l) => l()); }

export function subscribeUpdate(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function updateWaiting() { return waiting; }

function applyIfSafe() {
  if (!waiting || !updateSW) return;
  if (queue.busy() || (queue.unsavedCount() > 0 && !phoneStorageWorks())) return;
  if (Rest.current() || document.querySelector("dialog[open]") || document.activeElement?.matches("input, textarea")) return;
  void updateSW(true); // activates the new worker and reloads the page
}

export function startPwa() {
  if (!("serviceWorker" in navigator)) return;
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() { waiting = true; emit(); applyIfSafe(); },
    onRegisteredSW(_url, reg) { registration = reg; },
  });
  queue.subscribe(applyIfSafe);
  Rest.subscribe(applyIfSafe);
  window.addEventListener("hashchange", applyIfSafe);
  document.addEventListener("visibilitychange", () => {
    applyIfSafe();
    if (document.visibilityState === "visible") void registration?.update().catch(() => {});
  });
}

/** Settings → "Check for update". */
export async function checkForUpdate(): Promise<"updating" | "latest" | "unavailable" | "offline"> {
  if (!registration) return "unavailable";
  try { await registration.update(); } catch { return "offline"; }
  if (registration.installing || registration.waiting || waiting) return "updating";
  return "latest";
}

export const APP_VERSION = __APP_VERSION__;
export const BUILD_TIME = __BUILD_TIME__;
