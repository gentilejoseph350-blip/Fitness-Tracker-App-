/* Shown until the one-off database update has been run. The rest of the app keeps working. */
import { useState } from "react";
import * as Store from "../data/store";
import { toast } from "./common";
import sql from "../../supabase/migrations/20261227000000_fat2fit.sql?raw";

export function UpdateNeeded() {
  const [show, setShow] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(sql); toast("Copied. Now paste it into Supabase."); }
    catch { setShow(true); toast("Couldn't copy. Select the text below instead."); }
  };
  return (
    <section className="panel notice" data-testid="update-needed">
      <h2>One step left: update your database</h2>
      <p>The new app needs somewhere to keep your plan. This only adds to your database. Nothing you've logged is changed or removed.</p>
      <ol>
        <li>Tap Copy below. It's easiest on your laptop.</li>
        <li>Open Supabase, choose your project, then SQL Editor, then New query.</li>
        <li>Paste, and press Run. You should see “FAT2FIT database update done”.</li>
        <li>Come back here and tap Check again.</li>
      </ol>
      <div className="row"><button className="btn primary" onClick={copy}>Copy the update</button>
        <button className="btn" onClick={() => void Store.load({ id: Store.getUserId(), email: Store.getEmail() })}>Check again</button></div>
      {show && <textarea className="field code" readOnly rows={8} value={sql} aria-label="Database update" onFocus={(e) => e.target.select()} />}
    </section>
  );
}
