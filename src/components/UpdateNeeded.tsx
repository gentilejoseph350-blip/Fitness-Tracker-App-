/* Shown until the one-off database updates have been run. The rest of the app keeps working. */
import { useState } from "react";
import * as Store from "../data/store";
import { toast } from "./common";
import fat2fit from "../../supabase/migrations/20261227000000_fat2fit.sql?raw";
import stage1 from "../../supabase/migrations/20261228000000_stage1.sql?raw";
import stage2 from "../../supabase/migrations/20261229000000_stage2.sql?raw";

export function UpdateNeeded() {
  const [show, setShow] = useState(false);
  const [checking, setChecking] = useState(false);
  // Everything this database hasn't had yet, oldest first, as one thing to paste.
  const sql = [Store.needsUpdate() && fat2fit, Store.needsStage1() && stage1, stage2].filter(Boolean).join("\n\n");
  const copy = async () => {
    try { await navigator.clipboard.writeText(sql); toast("Copied. Now paste it into Supabase."); }
    catch { setShow(true); toast("Couldn't copy. Select the text instead."); }
  };
  const check = async () => {
    setChecking(true);
    const ok = await Store.refresh();
    setChecking(false);
    if (!ok) toast("Couldn't check just now. Try again.");
    else if (Store.needsStage2()) toast("Not there yet. Has it been run?");
  };
  return (
    <section className="panel notice" data-testid="update-needed">
      <h2>One step left: update your database</h2>
      <p>{Store.needsUpdate() ? "The app needs somewhere to keep your plan and everything you log." : Store.needsStage1() ? "Food, photos, Garmin, set notes, check-in results and settings need it." : "Food, progress photos and Garmin need somewhere to go."} This only adds to your database. Nothing you've logged is changed or removed.</p>
      <ol>
        <li>Tap Copy below. It's easiest on your laptop.</li>
        <li>Open Supabase, choose your project, then SQL Editor, then New query.</li>
        <li>Paste, and press Run. You should see “FAT2FIT stage 2 update done”.</li>
        <li>Come back here and tap Check again.</li>
      </ol>
      <div className="row"><button className="btn primary" onClick={copy}>Copy the update</button>
        <button className="btn" onClick={check} disabled={checking}>{checking ? "Checking…" : "Check again"}</button></div>
      {show && <textarea className="field code" readOnly rows={8} value={sql} aria-label="Database update" onFocus={(e) => e.target.select()} />}
    </section>
  );
}
