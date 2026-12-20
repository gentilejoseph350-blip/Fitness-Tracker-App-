import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import * as Store from "./data/store";
import { startPwa } from "./pwa";
import "./styles.css";
import "./phase1.css";

if (!location.hash) location.hash = "#/week";

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><App /></StrictMode>);

// Going to the background: send anything waiting on a typing pause right away.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") Store.queue.flush();
  else void Store.refreshIfIdle(); // back on screen: pick up changes made on another device
});
window.addEventListener("pagehide", () => Store.queue.flush());
// Desktop browsers: warn before closing the tab with unsaved changes (iOS ignores this).
window.addEventListener("beforeunload", (e) => {
  Store.queue.flush();
  if (Store.queue.unsavedCount() > 0) { e.preventDefault(); e.returnValue = ""; }
});

if (import.meta.env.PROD) startPwa();
