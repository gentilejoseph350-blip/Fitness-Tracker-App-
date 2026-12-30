import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import * as Store from "./data/store";
import * as Garmin from "./data/garmin";
import { askToKeep } from "./data/phone";
import { startPwa } from "./pwa";
import "./styles.css";

if (!location.hash) location.hash = "#/insights";

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><App /></StrictMode>);

// Going to the background: send anything waiting on a typing pause, and bring the phone's copy up to date.
const leaving = () => { Store.queue.flush(); Store.copyNow(); };
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") leaving();
  else { Store.nudge(); void Store.refresh(30000); Garmin.autoSync(); } // back on screen: send what's waiting, pick up changes from another device
});
// Signal is back. The timer is for when the phone doesn't say so.
window.addEventListener("online", () => Store.nudge());
setInterval(() => { if (document.visibilityState === "visible") Store.nudge(); }, 20000);
// Garmin: fetched when the app opens or comes back, if it's been a few hours.
Store.subscribe(Garmin.autoSync);
askToKeep();
window.addEventListener("pagehide", leaving);
// Desktop browsers: warn before closing the tab in the middle of a save (iOS ignores this).
window.addEventListener("beforeunload", (e) => {
  Store.queue.flush();
  if (Store.queue.busy() || (Store.queue.unsavedCount() > 0 && !Store.phoneStorageWorks())) { e.preventDefault(); e.returnValue = ""; }
});

if (import.meta.env.PROD) startPwa();
