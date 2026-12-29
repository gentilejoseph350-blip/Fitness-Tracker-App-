/* Bringing in what you logged in MyFitnessPal, from the file it gives you. Any spreadsheet with
   dates and weights, or dates and calories, works too. */
import { useEffect, useRef, useState } from "react";
import * as Store from "../data/store";
import { deleteWhere } from "../data/db";
import { mealName, type FoodEntry } from "../data/tables";
import { fixedId, likelyUnit, readMfp, toKg, type MfpFile } from "../lib/myfitnesspal";
import { friendlyError } from "../lib/supabase";
import { todayDate } from "../lib/dates";
import { Choice, Sheet, toast } from "./common";

const fullDate = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const count = (n: number, one: string, many: string) => n.toLocaleString("en-GB") + " " + (n === 1 ? one : many);

/** `file` = one that's already been picked, such as in the coach's chat. */
export function MfpSheet({ file: given, onClose }: { file?: File; onClose: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [got, setGot] = useState<MfpFile | null>(null), [unit, setUnit] = useState<"kg" | "lb">("kg"), [say, setSay] = useState(""), [busy, setBusy] = useState(false);
  const here = Store.rows("food"), before = here.filter((e) => e.source === "mfp").length;
  // Days you've already logged here are left alone, so nothing is counted twice.
  const logged = new Set(here.filter((e) => e.source !== "mfp").map((e) => e.date));
  const meals = got?.meals.filter((m) => !logged.has(m.date)) || [], days = meals.map((m) => m.date).sort();
  const have = new Set(Store.weighIns(true).map((w) => w.date)), weights = got?.weights.filter((w) => !have.has(w.date)) || [];

  const choose = async (f: File | undefined) => {
    if (!f) return;
    setSay("Reading…"); setGot(null);
    try { const x = await readMfp(f); setGot(x); setUnit(likelyUnit(x.weights, Store.bodyweightOn(todayDate()))); setSay(""); } catch (e) { setSay((e as Error).message); }
  };
  useEffect(() => { void choose(given); }, [given]);
  const bring = async () => {
    setBusy(true); setSay("");
    try {
      const at = new Date().toISOString(), who = Store.getUserId();
      const items: FoodEntry[] = await Promise.all(meals.map(async (m) => ({ id: await fixedId("mfp", who, m.date, m.meal), createdAt: at, date: m.date, meal: m.meal, name: mealName(m.meal) + " from MyFitnessPal", brand: "", amount: null, unit: "", kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, estimated: false, source: "mfp", ref: "mfp:" + m.date + ":" + m.meal, note: "" })));
      if (items.length) await Store.putMany("food", items);
      const n = weights.length ? await Store.addWeighIns(weights.map((w) => ({ date: w.date, kg: toKg(w.weight, unit) }))) : 0;
      toast("Imported"); setGot(null);
      setSay("Imported " + count(items.length, "meal", "meals") + (n ? " and " + count(n, "weigh-in", "weigh-ins") : "") + ".");
    } catch (e) { setSay("That didn't finish: " + friendlyError(e) + " It's safe to try again. Nothing goes in twice."); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirm("Remove all " + count(before, "meal", "meals") + " imported from MyFitnessPal? Food you logged here stays. This can't be undone, but you can import the file again.")) return;
    setBusy(true); setSay("");
    try { await deleteWhere("food_entries", { source: "mfp" }); await Store.refresh(); setSay("Removed."); } catch (e) { setSay("Couldn't remove them: " + friendlyError(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet title={given ? "Food and weight from a file" : "Import from MyFitnessPal"} onClose={onClose}>
      {!got && !given && <><p>On the MyFitnessPal website, open Reports, then Export data. It emails you a zip file. Choose that file here.</p>
        <p className="dim">MyFitnessPal only gives this to Premium members, and it only has a total for each meal, not each food. It isn't worth paying for just to do this.</p></>}
      <input ref={file} type="file" accept=".zip,.csv,application/zip,text/csv" hidden data-testid="mfp-file" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
      {got && <div className="outcome" data-testid="mfp-preview">
        <p>{meals.length ? <><b>{count(meals.length, "meal", "meals")}</b>, {fullDate(days[0])} to {fullDate(days[days.length - 1])}.</> : "No new meals."}{got.meals.length > meals.length && " Days you've already logged here are left out."}</p>
        {got.weights.length > 0 && <p>{weights.length ? <><b>{count(weights.length, "weigh-in", "weigh-ins")}</b> for days that don't have one.</> : "No new weigh-ins."}</p>}
        {got.skipped > 0 && <p className="dim">{count(got.skipped, "line", "lines")} couldn't be read, so {got.skipped === 1 ? "it's" : "they're"} left out.</p>}
        {weights.length > 0 && <Choice label="Weights are in" value={unit} options={[{ v: "kg", text: "Weights are in kg" }, { v: "lb", text: "In pounds" }]} onChange={setUnit} />}
      </div>}
      {say && <p className="outcome" role="status">{say}</p>}
      {got && (meals.length > 0 || weights.length > 0) ? <button className="btn primary big wide" disabled={busy} data-testid="mfp-import" onClick={() => void bring()}>{busy ? "Importing…" : "Import"}</button>
        : <button className="btn primary big wide" disabled={busy} onClick={() => file.current?.click()}>Choose the file</button>}
      {before > 0 && !got && <button className="btn danger wide" disabled={busy} onClick={() => void remove()}>Remove {count(before, "imported meal", "imported meals")}</button>}
      <p className="dim">Exercise in the file isn't brought in.</p>
    </Sheet>
  );
}
