/* The panels for logging food: how much of it, quick add, your own foods and saved meals. */
import { useEffect, useRef, useState } from "react";
import * as Store from "../data/store";
import { read, type FoodGuess } from "../data/coachApi";
import { findFood } from "../data/foodList";
import { MEALS, mealName, type Food, type FoodEntry, type Meal, type MealItem, type Nutrition, type SavedMeal } from "../data/tables";
import { amountText, nice, oddNumbers, offRef, pickAgain, pickOf, portion, resize, totals, type FoodPick } from "../lib/food";
import { shrink } from "../lib/image";
import { todayDate } from "../lib/dates";
import { Choice, ICONS, NumInput, Sheet, toast } from "./common";

const number = (t: string) => { const n = Number(t.trim().replace(",", ".")); return t.trim() && isFinite(n) && n >= 0 ? n : null; };
const text = (n: number | null) => (n == null ? "" : nice(n));

/** Put something in the diary. Shop-bought food is also kept in your own foods, so next time
    it's there without signal. */
export function logFood(pick: FoodPick, amount: number, unit: string, meal: Meal, date: string): FoodEntry {
  let ref = pick.ref;
  if (ref.startsWith(offRef)) {
    const have = Store.rows("foods").find((f) => f.ref === ref || (f.barcode && f.barcode === pick.barcode));
    const f: Food = have || { ...Store.fresh(), name: pick.name, brand: pick.brand, barcode: pick.barcode || null, ref, per: pick.per, unit: pick.unit === "ml" ? "ml" : "g", kcal: pick.kcal, protein: pick.protein, carbs: pick.carbs, fat: pick.fat, servingName: pick.serving?.name || "", servingAmount: pick.serving?.amount || null };
    if (!have) Store.putRow("foods", f);
    ref = "mine:" + f.id;
  }
  const e: FoodEntry = { ...Store.fresh(), date, meal, name: pick.name, brand: pick.brand, amount, unit: unit.slice(0, 40), ...portion(pick, amount, unit), estimated: !!pick.estimated, source: "app", ref, note: "" };
  Store.putRow("food", e);
  return e;
}
export function logItems(items: MealItem[], meal: Meal, date: string, source = "app", by = 1): FoodEntry[] {
  return items.map((i) => {
    const e: FoodEntry = { ...Store.fresh(), date, meal, name: i.name, brand: i.brand, amount: i.amount, unit: i.unit, kcal: i.kcal, protein: i.protein, carbs: i.carbs, fat: i.fat, estimated: i.estimated, source, ref: i.ref, note: "" };
    const x = by === 1 ? e : e.amount ? resize(e, e.amount * by) : { ...resize({ ...e, amount: 1 }, by), amount: null };
    Store.putRow("food", x);
    return x;
  });
}

// ---------------- small parts ----------------
export function Numbers({ n }: { n: Nutrition }) {
  const g = (v: number | null) => (v == null ? "?" : nice(Math.round(v)));
  return (
    <dl className="numbers">
      <div><dt>kcal</dt><dd>{Math.round(n.kcal)}</dd></div><div><dt>protein</dt><dd>{g(n.protein)}<i>g</i></dd></div><div><dt>carbs</dt><dd>{g(n.carbs)}<i>g</i></dd></div><div><dt>fat</dt><dd>{g(n.fat)}<i>g</i></dd></div>
    </dl>
  );
}
type Typed = { kcal: string; protein: string; carbs: string; fat: string };
const typedOf = (n: Partial<Nutrition>): Typed => ({ kcal: text(n.kcal ?? null), protein: text(n.protein ?? null), carbs: text(n.carbs ?? null), fat: text(n.fat ?? null) });
/** Typed numbers → real ones, or what's wrong. Anything left empty stays "not known". */
function readNumbers(t: Typed): Nutrition | string {
  const kcal = number(t.kcal);
  if (kcal == null || kcal > 20000) return "Enter the calories.";
  const out: Nutrition = { kcal, protein: null, carbs: null, fat: null };
  for (const k of ["protein", "carbs", "fat"] as const) { const n = number(t[k]); if (t[k].trim() && (n == null || n > 5000)) return "Check the " + k + "."; out[k] = n; }
  return out;
}
function NumberFields({ value, onChange }: { value: Typed; onChange: (v: Typed) => void }) {
  const box = (k: keyof Typed, name: string) => <label key={k}><span className="label">{name}</span><NumInput className="field num" value={value[k]} onChange={(v) => onChange({ ...value, [k]: v })} placeholder={k === "kcal" ? "" : "–"} testId={"num-" + k} /></label>;
  return <div className="four">{box("kcal", "kcal")}{box("protein", "Protein g")}{box("carbs", "Carbs g")}{box("fat", "Fat g")}</div>;
}
export function MealChoice({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  return <div className="meals"><Choice label="Meal" value={value} options={MEALS.map((m) => ({ v: m.id, text: m.name }))} onChange={onChange} /></div>;
}

// ---------------- how much? ----------------
/** For adding a food, and for changing one that's already in the diary. */
export function AmountSheet({ pick: p0, entry, meal: meal0, date, onDone, onEditFood, onClose }: {
  pick: FoodPick; entry?: FoodEntry; meal: Meal; date: string; onDone: (e: FoodEntry) => void; onEditFood?: (f: Food) => void; onClose: () => void;
}) {
  const [pick, setPick] = useState(p0);
  const units = pick.serving ? [pick.serving.name, pick.unit] : [pick.unit];
  const start = pick.last && units.includes(pick.last.unit) ? pick.last : pick.serving ? { amount: 1, unit: pick.serving.name } : { amount: pick.unit === "g" || pick.unit === "ml" ? pick.per : 1, unit: pick.unit };
  const [unit, setUnit] = useState(start.unit);
  const [amount, setAmount] = useState(nice(start.amount));
  const [meal, setMeal] = useState(meal0);
  const [own, setOwn] = useState<Typed | null>(entry && entry.amount == null ? typedOf(entry) : null);   // numbers typed over
  const [say, setSay] = useState("");
  const n = number(amount), weighed = unit === "g" || unit === "ml", step = weighed ? (n != null && n <= 30 ? 5 : 10) : 0.5;
  const now = own ? readNumbers(own) : n ? portion(pick, n, unit) : null;
  const odd = !entry && !own ? oddNumbers(pick, pick.per, pick.unit) : null;
  const mine = pick.ref.startsWith("mine:") ? Store.row("foods", pick.ref.slice(5)) : undefined;
  const other = (u: string) => {
    if (u === unit) return;
    // Keep the same quantity: 2 slices becomes 80 g.
    const size = pick.serving!.amount, v = n == null ? "" : u === pick.unit ? nice(Math.round(n * size)) : nice(Math.max(0.5, Math.round((n / size) * 2) / 2));
    setUnit(u); setAmount(v);
  };
  const save = () => {
    if (!now) return setSay("How much did you have?");
    if (typeof now === "string") return setSay(now);
    if (!entry) return onDone(logFood(pick, n!, unit, meal, date));
    const e: FoodEntry = { ...entry, ...now, meal, amount: own && entry.amount == null ? null : n, unit: own && entry.amount == null ? entry.unit : unit.slice(0, 40) };
    Store.putRow("food", e); onDone(e);
  };
  return (
    <Sheet title={pick.name} onClose={onClose}>
      {(pick.brand || pick.unit !== "serving") && <p className="dim under">{[pick.brand, pick.unit === "g" || pick.unit === "ml" ? (pick.per === 100 ? Math.round(pick.kcal) + " kcal per 100 " + pick.unit : "") : ""].filter(Boolean).join(", ")}</p>}
      {!(own && entry?.amount == null) && <>
        <div className="stepper">
          <button className="btn" aria-label="Less" onClick={() => setAmount(nice(Math.max(step, (n || 0) - step)))}>−</button>
          <NumInput className="field num" value={amount} onChange={setAmount} ariaLabel="Amount" testId="amount" />
          <button className="btn" aria-label="More" onClick={() => setAmount(nice((n || 0) + step))}>+</button>
        </div>
        {units.length > 1 ? <Choice label="Measured in" value={unit} options={[{ v: pick.serving!.name, text: "× " + pick.serving!.name + " (" + (pick.serving!.about ? "about " : "") + nice(pick.serving!.amount) + " " + pick.unit + ")" }, { v: pick.unit, text: pick.unit === "ml" ? "ml" : "grams" }]} onChange={other} />
          : <p className="dim center">{pick.unit === "g" ? "grams" : pick.unit === "ml" ? "ml" : "× " + pick.unit}</p>}
      </>}
      {own ? <NumberFields value={own} onChange={setOwn} /> : now && typeof now !== "string" && <Numbers n={now} />}
      {odd && <p className="outcome">{odd}</p>}
      <MealChoice value={meal} onChange={setMeal} />
      {say && <p className="bad" role="alert">{say}</p>}
      <button className="btn primary big wide" data-testid="amount-save" onClick={save}>{entry ? "Save" : "Add to " + mealName(meal).toLowerCase()}</button>
      <div className="row">
        {entry && !own && <button className="btn quiet" onClick={() => setOwn(typedOf(now && typeof now !== "string" ? now : entry))}>Change the numbers</button>}
        {entry && <button className="btn danger" data-testid="entry-delete" onClick={() => { Store.dropRow("food", entry); toast("Deleted"); onClose(); }}>Delete</button>}
        {!entry && mine && onEditFood && <button className="btn quiet" onClick={() => onEditFood(mine)}>Edit this food</button>}
        {!entry && pick.ref.startsWith(offRef) && <button className="btn quiet" onClick={() => setPick({ ...pick, ref: "" })} hidden />}
      </div>
    </Sheet>
  );
}
export function EntrySheet({ entry, onClose }: { entry: FoodEntry; onClose: () => void }) {
  const again = pickAgain(entry, findFood);
  // Keep the numbers you logged: only a change of amount or unit should change them.
  const same = entry.amount ? portion(again, entry.amount, entry.unit) : null;
  const pick = same && Math.abs(same.kcal - entry.kcal) <= 1 ? again : pickAgain({ ...entry, ref: "" }, () => null);
  return <AmountSheet pick={{ ...pick, name: entry.name, brand: entry.brand }} entry={entry} meal={entry.meal} date={entry.date} onDone={() => { toast("Saved"); onClose(); }} onClose={onClose} />;
}

// ---------------- quick add ----------------
export function QuickAddSheet({ meal: meal0, date, onDone, onClose }: { meal: Meal; date: string; onDone: (e: FoodEntry) => void; onClose: () => void }) {
  const [name, setName] = useState(""), [n, setN] = useState(typedOf({})), [meal, setMeal] = useState(meal0), [keep, setKeep] = useState<"once" | "keep">("once"), [say, setSay] = useState("");
  const save = () => {
    const x = readNumbers(n), called = name.trim().slice(0, 200);
    if (typeof x === "string") return setSay(x);
    if (keep === "keep" && !called) return setSay("Give it a name so you can find it again.");
    if (keep === "once") {
      const e: FoodEntry = { ...Store.fresh(), date, meal, name: called || "Quick add", brand: "", amount: null, unit: "", ...x, estimated: false, source: "app", ref: "", note: "" };
      Store.putRow("food", e); return onDone(e);
    }
    const f: Food = { ...Store.fresh(), name: called, brand: "", barcode: null, ref: "", per: 1, unit: "serving", ...x, servingName: "", servingAmount: null };
    Store.putRow("foods", f); onDone(logFood(pickOf(f), 1, "serving", meal, date));
  };
  return (
    <Sheet title="Quick add" onClose={onClose}>
      <NumberFields value={n} onChange={setN} />
      <input className="field" value={name} placeholder="What was it? (optional)" aria-label="What was it?" maxLength={200} onChange={(e) => setName(e.target.value)} />
      <MealChoice value={meal} onChange={setMeal} />
      <Choice label="Keep it?" value={keep} options={[{ v: "once", text: "Just this once" }, { v: "keep", text: "Keep in my foods" }]} onChange={setKeep} />
      {say && <p className="bad" role="alert">{say}</p>}
      <button className="btn primary big wide" data-testid="quick-save" onClick={save}>Add to {mealName(meal).toLowerCase()}</button>
    </Sheet>
  );
}

// ---------------- your own food, from its label ----------------
type Per = "g" | "ml" | "serving";
export function OwnFoodSheet({ food, barcode, about, onSaved, onClose }: { food?: Food; barcode?: string; about?: string; onSaved: (f: Food | null) => void; onClose: () => void }) {
  const [name, setName] = useState(food?.name || ""), [brand, setBrand] = useState(food?.brand || "");
  const [per, setPer] = useState<Per>(food?.unit || "g"), [n, setN] = useState(typedOf(food || {}));
  const [size, setSize] = useState(text(food?.servingAmount ?? null)), [called, setCalled] = useState(food?.servingName || "");
  const [say, setSay] = useState(about || ""), [busy, setBusy] = useState(false), [checked, setChecked] = useState("");
  const photo = useRef<HTMLInputElement>(null);
  const fromLabel = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setSay("Reading the label…");
    try {
      const r = await read("label", [(await shrink(f, 1500, 0.85)).blob]);
      if (!r.found || r.kcal == null) return setSay("Couldn't read the numbers. Try again straight on, close up and in good light, or type them in.");
      setN(typedOf({ kcal: r.kcal, protein: r.protein_g, carbs: r.carbs_g, fat: r.fat_g }));
      setPer(r.per === "100ml" ? "ml" : r.per === "serving" ? "serving" : "g");
      if (r.name && !name) setName(r.name.slice(0, 200));
      if (r.brand && !brand) setBrand(r.brand.slice(0, 80));
      if (r.serving_amount && r.per !== "serving") { setSize(text(r.serving_amount)); setCalled(r.serving_name.slice(0, 30)); }
      setSay("Check these against the label before you save.");
    } catch (e) { setSay((e as Error).message); } finally { setBusy(false); }
  };
  const save = () => {
    const x = readNumbers(n), amount = number(size);
    if (!name.trim()) return setSay("What's it called?");
    if (typeof x === "string") return setSay(x);
    const odd = per === "serving" ? null : oddNumbers(x, 100, per);
    if (odd && checked !== odd) { setChecked(odd); return setSay(odd + " Tap Save again if it's right."); }
    const f: Food = { ...(food || Store.fresh()), name: name.trim(), brand: brand.trim(), barcode: food?.barcode ?? barcode ?? null, ref: food?.ref || "", per: per === "serving" ? 1 : 100, unit: per, ...x, servingName: per === "serving" ? "" : called.trim().slice(0, 40), servingAmount: per === "serving" ? null : amount || null };
    Store.putRow("foods", f); onSaved(f);
  };
  return (
    <Sheet title={food ? "Edit this food" : "Your own food"} onClose={onClose}>
      {say && <p className="outcome" role="status">{say}</p>}
      {!food && <button className="btn wide" disabled={busy} onClick={() => photo.current?.click()}>{busy ? "Reading…" : "Photograph the label"}</button>}
      <input ref={photo} type="file" accept="image/*" hidden data-testid="label-photo" onChange={(e) => { void fromLabel(e.target.files?.[0]); e.target.value = ""; }} />
      <input className="field" value={name} placeholder="Name" aria-label="Name" maxLength={200} data-testid="own-name" onChange={(e) => setName(e.target.value)} />
      <input className="field" value={brand} placeholder="Brand (optional)" aria-label="Brand" maxLength={80} onChange={(e) => setBrand(e.target.value)} />
      <Choice label="The numbers are for" value={per} options={[{ v: "g", text: "Per 100 g" }, { v: "ml", text: "Per 100 ml" }, { v: "serving", text: "Per serving" }]} onChange={setPer} />
      <NumberFields value={n} onChange={setN} />
      {per !== "serving" && <div className="serving"><label><span className="label">One serving is (optional)</span><input className="field" value={called} placeholder="slice, pot, bar" maxLength={30} onChange={(e) => setCalled(e.target.value)} /></label>
        <label><span className="label">{per === "ml" ? "ml" : "Grams"}</span><NumInput className="field num" value={size} onChange={setSize} /></label></div>}
      <button className="btn primary big wide" data-testid="own-save" onClick={save}>Save</button>
      {food && <button className="btn danger wide" onClick={() => { if (confirm("Delete " + food.name + " from your foods? What you've already logged stays.")) { Store.dropRow("foods", food); onSaved(null); } }}>Delete this food</button>}
    </Sheet>
  );
}

// ---------------- a photo of your plate ----------------
export function PhotoSheet({ meal: meal0, date, onDone, onClose }: { meal: Meal; date: string; onDone: (e: FoodEntry[]) => void; onClose: () => void }) {
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null), [words, setWords] = useState(""), [busy, setBusy] = useState(false), [say, setSay] = useState("");
  const [guess, setGuess] = useState<FoodGuess | null>(null), [rows, setRows] = useState<{ on: boolean; name: string; kcal: string }[]>([]), [meal, setMeal] = useState(meal0);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);
  const choose = async (f: File | undefined) => {
    if (!f) return;
    setSay(""); setGuess(null);
    try { const { blob } = await shrink(f, 1100, 0.8); setShot({ blob, url: URL.createObjectURL(blob) }); } catch (e) { setSay((e as Error).message); }
  };
  const ask = async () => {
    setBusy(true); setSay("");
    try {
      const g = await read("food", [shot!.blob], words);
      const ok = g.items.filter((i) => i.name && isFinite(i.kcal) && i.kcal >= 0 && i.kcal < 10000);
      setGuess({ ...g, items: ok }); setRows(ok.map((i) => ({ on: true, name: i.name.slice(0, 200), kcal: nice(Math.round(i.kcal)) })));
      if (!ok.length) setSay(g.unsure || "No food found in that photo. Try another one.");
    } catch (e) { setSay((e as Error).message); } finally { setBusy(false); }
  };
  const items = (): MealItem[] => (guess?.items || []).flatMap((i, x) => {
    const r = rows[x], kcal = number(r.kcal), by = kcal != null && i.kcal > 0 ? kcal / i.kcal : 1;
    if (!r.on || kcal == null) return [];
    const g = (v: number) => (isFinite(v) && v >= 0 ? Math.round(v * by * 10) / 10 : null), weight = isFinite(i.grams) && i.grams > 0 ? Math.round(i.grams * by) : null;
    return [{ name: r.name.trim() || "Food", brand: "", amount: weight, unit: weight ? "g" : "", kcal: Math.round(kcal), protein: g(i.protein_g), carbs: g(i.carbs_g), fat: g(i.fat_g), estimated: true, ref: "" }];
  });
  const chosen = items(), set = (x: number, p: Partial<(typeof rows)[number]>) => setRows(rows.map((r, i) => (i === x ? { ...r, ...p } : r)));
  return (
    <Sheet title="Estimate from a photo" onClose={onClose}>
      <input ref={file} type="file" accept="image/*" hidden data-testid="food-photo" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
      {!shot ? <><p>Take it from above, with a fork or your hand in the picture for size.</p><button className="btn primary big wide" onClick={() => file.current?.click()}>Take or choose a photo</button></>
        : <img className="shot" src={shot.url} alt="Your photo" />}
      {shot && !guess?.items.length && <>
        <input className="field" value={words} placeholder="Anything it can't see? Cooked in butter…" aria-label="Anything it can't see?" maxLength={300} onChange={(e) => setWords(e.target.value)} />
        <button className="btn primary big wide" disabled={busy} data-testid="photo-ask" onClick={() => void ask()}>{busy ? "Looking…" : "Estimate it"}</button>
        <button className="btn quiet wide" disabled={busy} onClick={() => file.current?.click()}>Choose another photo</button></>}
      {say && <p className="outcome" role="alert">{say}</p>}
      {!!guess?.items.length && <>
        <div className="guesses">{guess.items.map((i, x) => (
          <div key={x} className={rows[x].on ? "" : "off"}>
            <button className="tickbtn" aria-pressed={rows[x].on} aria-label={"Include " + i.name} onClick={() => set(x, { on: !rows[x].on })}>{ICONS.check()}</button>
            <label><input value={rows[x].name} aria-label="Name" onChange={(e) => set(x, { name: e.target.value })} /><span className="dim">{i.portion}</span></label>
            <label className="kcal"><NumInput className="field num" value={rows[x].kcal} onChange={(v) => set(x, { kcal: v })} ariaLabel={"Calories in " + i.name} /><span className="dim">kcal</span></label>
          </div>
        ))}</div>
        <Numbers n={totals(chosen)} />
        <p className="dim">These are estimates, and can easily be a quarter out either way. {guess.unsure}</p>
        <MealChoice value={meal} onChange={setMeal} />
        <button className="btn primary big wide" data-testid="photo-save" disabled={!chosen.length} onClick={() => onDone(logItems(chosen, meal, date, "photo"))}>Add {chosen.length === 1 ? "it" : chosen.length + " items"} to {mealName(meal).toLowerCase()}</button>
      </>}
      <p className="dim">The photo is sent to Claude to be read. It isn't kept. It uses a little of today's coach limit.</p>
    </Sheet>
  );
}

// ---------------- saved meals ----------------
export function SavedMealSheet({ saved, meal: meal0, date, onDone, onClose }: { saved: SavedMeal; meal: Meal; date: string; onDone: (e: FoodEntry[]) => void; onClose: () => void }) {
  const [meal, setMeal] = useState(meal0), [off, setOff] = useState<number[]>([]), [by, setBy] = useState<"0.5" | "1" | "1.5" | "2">("1");
  const chosen = saved.items.filter((_, i) => !off.includes(i)), t = totals(chosen), x = Number(by);
  return (
    <Sheet title={saved.name} onClose={onClose}>
      <div className="list tight">{saved.items.map((i, n) => (
        <button key={n} className={"listrow" + (off.includes(n) ? " past" : "")} aria-pressed={!off.includes(n)} onClick={() => setOff(off.includes(n) ? off.filter((o) => o !== n) : [...off, n])}>
          <span><b>{i.name}</b><span className="dim">{off.includes(n) ? "left out" : amountText(i.amount, i.unit)}</span></span><span className="dim">{Math.round(i.kcal)}</span></button>
      ))}</div>
      <Choice label="How much of it" value={by} options={[{ v: "0.5", text: "Half" }, { v: "1", text: "All of it" }, { v: "1.5", text: "1½" }, { v: "2", text: "Double" }]} onChange={setBy} />
      <Numbers n={{ kcal: t.kcal * x, protein: t.protein * x, carbs: t.carbs * x, fat: t.fat * x }} />
      <MealChoice value={meal} onChange={setMeal} />
      <button className="btn primary big wide" data-testid="meal-add" disabled={!chosen.length} onClick={() => onDone(logItems(chosen, meal, date, "app", x))}>Add to {mealName(meal).toLowerCase()}</button>
      <button className="btn danger wide" onClick={() => { if (confirm("Delete the saved meal “" + saved.name + "”? What you've already logged stays.")) { Store.dropRow("meals", saved); toast("Deleted"); onClose(); } }}>Delete this saved meal</button>
    </Sheet>
  );
}
/** One meal of the day: its total, and what you can do with all of it. */
export function MealSheet({ meal, date, onClose }: { meal: Meal; date: string; onClose: () => void }) {
  const entries = Store.rows("food").filter((e) => e.date === date && e.meal === meal).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const [name, setName] = useState(""), [to, setTo] = useState(todayDate());
  const items = (): MealItem[] => entries.map(({ name: n, brand, amount, unit, kcal, protein, carbs, fat, estimated, ref }) => ({ name: n, brand, amount, unit, kcal, protein, carbs, fat, estimated, ref }));
  const save = () => {
    const called = name.trim(), was = Store.rows("meals").find((m) => m.name.toLowerCase() === called.toLowerCase());
    if (!called || (was && !confirm("You already have a meal called “" + was.name + "”. Replace it?"))) return;
    Store.putRow("meals", { ...(was || Store.fresh()), name: called, items: items() });
    toast("Saved. It's on the Add food screen."); onClose();
  };
  return (
    <Sheet title={mealName(meal)} onClose={onClose}>
      <Numbers n={totals(entries)} />
      <form className="typecode" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input className="field" value={name} placeholder="Name it to save it as a meal" aria-label="Name for the saved meal" maxLength={100} data-testid="meal-name" onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" disabled={!name.trim()}>Save</button>
      </form>
      <div className="typecode"><input className="field" type="date" value={to} aria-label="Copy to which day" onChange={(e) => setTo(e.target.value || todayDate())} />
        <button className="btn" disabled={to === date} onClick={() => { logItems(items(), meal, to); toast("Copied"); onClose(); }}>Copy here</button></div>
      <button className="btn danger wide" onClick={() => { if (confirm("Delete all " + entries.length + " items in this " + mealName(meal).toLowerCase() + "?")) { entries.forEach((e) => Store.dropRow("food", e)); toast("Deleted"); onClose(); } }}>Delete this whole meal</button>
    </Sheet>
  );
}
