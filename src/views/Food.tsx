/* The Food tab: a day's food against your targets, then each meal in its own section, shut until
   you tap it. And the screen for adding to it. */
import { useEffect, useMemo, useRef, useState } from "react";
import { lookAt, targetNow } from "../data/eating";
import { dayOn } from "../data/garmin";
import * as Store from "../data/store";
import { addWater, allFoods, drinkMl, findFood, foodOn, lastAmounts, lastMeal, logFood, logItems, targetsOn, useFoodList, usesSince } from "../data/foodList";
import { lookUp, searchBrands } from "../data/openFoodFacts";
import { MEALS, mealName, type Food, type FoodEntry, type Meal, type SavedMeal } from "../data/tables";
import { AmountSheet, EntrySheet, MealSheet, OwnFoodSheet, PhotoSheet, QuickAddSheet, SavedMealSheet } from "../components/FoodSheets";
import { ICONS, tie, toast, useStore } from "../components/common";
import { Fold } from "../components/Fold";
import { MealIdeas } from "../components/MealIdeas";
import { MfpSheet } from "../components/MfpSheet";
import { TextBox } from "../components/Mic";
import { Scanner } from "../components/Scanner";
import { UpdateNeeded } from "../components/UpdateNeeded";
import type { IconName } from "../components/Widgets";
import { amountText, litres, mealAt, nice, pickOf, portion, realBarcode, recentFoods, sameBarcode, searchFoods, totals, wordsOf, type FoodPick, type FoodTargets, type Totals } from "../lib/food";
import { addDays, dayDate, daysBetween, isDate, longDate, relativeDate, todayDate } from "../lib/dates";

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
const AHEAD = 7;   // days in front you can plan food for
const FIRST = 12;  // results before "Show more", so shop-bought search is never far down
const addTo = (meal: Meal, date: string) => "#/add/" + meal + "@" + date;
export const addNow = (date: string) => addTo(mealAt(new Date().getHours()), date);

// ---------------- the day ----------------
export function FoodView({ date: asked }: { date: string }) {
  useStore();
  useFoodList();
  const today = todayDate(), date = isDate(asked) ? asked : today;
  const [entry, setEntry] = useState<FoodEntry | null>(null), [meal, setMeal] = useState<Meal | null>(null), [mfp, setMfp] = useState(false);
  if (Store.needsStage2()) return <div className="view"><header className="top"><h1>Food</h1></header><UpdateNeeded /></div>;
  const all = foodOn(date), ahead = daysBetween(today, date);
  const go = (d: string) => location.replace("#/food/" + d);
  return (
    <div className="view food">
      <header className="top">
        <button className="iconbtn" aria-label="The day before" onClick={() => go(addDays(date, -1))}>{ICONS.back()}</button>
        <div className="daypick"><h1>{Math.abs(ahead) <= 1 ? relativeDate(date, today).replace(/^./, (c) => c.toUpperCase()) : dayDate(date)}</h1><span className="dim">{Math.abs(ahead) <= 1 ? longDate(date) : ahead < 0 ? -ahead + " days ago" : "in " + ahead + " days"}</span>
          <input type="date" value={date} max={addDays(today, AHEAD)} aria-label="Choose a day" onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* it opens by itself */ } }} onChange={(e) => e.target.value && go(e.target.value)} /></div>
        <button className="iconbtn" aria-label="The day after" disabled={ahead >= AHEAD} onClick={() => go(addDays(date, 1))}>{ICONS.right()}</button>
      </header>
      <DaySummary t={totals(all)} targets={targetsOn(date)} any={all.length > 0} burned={dayOn(date)?.kcal_total} soFar={date === today} />
      {date === today && <News today={today} />}
      <Meals key={date} date={date} today={today} all={all} onEntry={setEntry} onMeal={setMeal} />
      {date === today && <LookBack today={today} />}
      <button className="btn quiet" onClick={() => setMfp(true)}>Import from MyFitnessPal</button>
      <div className="dock"><a className="btn primary big wide" data-testid="add-food" href={addNow(date)}>Add food</a></div>
      {entry && <EntrySheet entry={entry} onClose={() => setEntry(null)} />}
      {meal && <MealSheet meal={meal} date={date} onClose={() => setMeal(null)} />}
      {mfp && <MfpSheet onClose={() => setMfp(false)} />}
    </div>
  );
}

export function Bar({ value, of, hit }: { value: number; of: number; hit?: boolean }) {
  return <span className={"bar" + (hit && value >= of ? " hit" : "")} aria-hidden="true"><i style={{ width: Math.min(100, of ? (value / of) * 100 : 0) + "%" }} /></span>;
}
const list = (words: string[]) => (words.length < 2 ? words.join("") : words.slice(0, -1).join(", ") + " and " + words[words.length - 1]);

function DaySummary({ t, targets, any, burned, soFar }: { t: Totals; targets: FoodTargets | null; any: boolean; burned?: number; soFar: boolean }) {
  const left = targets ? targets.kcal - t.kcal : 0;
  return (
    <section className="card in-food daysum" aria-label={soFar ? "Today's total" : "The day's total"}>
      <p><b className="bignum">{n0(targets ? Math.abs(left) : t.kcal)}</b> {!targets ? "kcal so far" : left >= 0 ? "kcal left" : "kcal over"}</p>
      {targets && <><Bar value={t.kcal} of={targets.kcal} /><p className="dim">{n0(t.kcal)} eaten of {n0(targets.kcal)}{soFar && <>. <a href="#/eating/target" data-testid="why-kcal">Why {n0(targets.kcal)}?</a></>}</p></>}
      <div className="macros">{(["protein", "carbs", "fat"] as const).map((k) => (
        <div key={k}><span>{k[0].toUpperCase() + k.slice(1)}</span><b>{n0(t[k])}{targets ? <i> of {targets[k]} g</i> : <i> g</i>}</b>{targets && <Bar value={t[k]} of={targets[k]} hit={k === "protein"} />}</div>
      ))}</div>
      {any && t.unknown.length > 0 && <p className="dim">Some of this food doesn't say how much {list(t.unknown)} it has, so the real total is higher.</p>}
      {t.estimated && <p className="dim">Includes estimates.</p>}
      {!!burned && <p className="dim" data-testid="burned">Your watch says you{soFar ? "'ve burned " + n0(burned) + " kcal so far." : " burned " + n0(burned) + " kcal."}</p>}
    </section>
  );
}

/** A target that's just changed, or is about to. */
function News({ today }: { today: string }) {
  const news = targetNow(today)?.news;
  return news ? <div className="list lookback"><a className="listrow" href="#/eating/target" data-testid="target-news"><span><b>{tie(news)}</b><span className="dim">See why</span></span><span className="chev">{ICONS.right()}</span></a></div> : null;
}
/** One line on how you've been eating, with the whole story a tap away. */
function LookBack({ today }: { today: string }) {
  const l = lookAt(today);
  if (!l.days && !Store.rows("food").length) return null;   // nothing to look back on yet
  return <div className="list lookback"><a className="listrow" href="#/eating" data-testid="look-back"><span><b>How you're eating</b><span className="dim">{tie(l.short)}</span></span><span className="chev">{ICONS.right()}</span></a></div>;
}

const MEAL_ICON: Record<Meal, IconName> = { breakfast: "sunrise", lunch: "sun", dinner: "food", snacks: "snack", drinks: "drink" };
/** What was open when you went to add something, so it still is when you come straight back. Any
    other way in and everything starts shut. */
let openThen = { date: "", ids: [] as string[] };
const forget = () => { openThen = { date: "", ids: [] }; }, goingTo = (screen: string) => location.hash.startsWith("#/" + screen);
function Meals({ date, today, all, onEntry, onMeal }: { date: string; today: string; all: FoodEntry[]; onEntry: (e: FoodEntry) => void; onMeal: (m: Meal) => void }) {
  const [open, setOpen] = useState<string[]>(() => (openThen.date === date ? openThen.ids : [])), now = useRef(open);
  now.current = open;
  useEffect(() => { forget(); return () => { if (goingTo("add")) openThen = { date, ids: now.current }; }; }, []);
  const toggle = (id: string) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  return <div className="folds">
    {MEALS.map((m) => <MealFold key={m.id} meal={m.id} date={date} today={today} entries={all.filter((e) => e.meal === m.id)} open={open.includes(m.id)} onToggle={() => toggle(m.id)} onEntry={onEntry} onMeal={() => onMeal(m.id)} />)}
    {date === today && <MealIdeas today={today} unfolded={open.includes("ideas")} onToggle={() => toggle("ideas")} />}
  </div>;
}
function MealFold({ meal, date, today, entries, open, onToggle, onEntry, onMeal }: { meal: Meal; date: string; today: string; entries: FoodEntry[]; open: boolean; onToggle: () => void; onEntry: (e: FoodEntry) => void; onMeal: () => void }) {
  const name = mealName(meal), drinks = meal === "drinks", ml = drinks ? entries.reduce((n, e) => n + drinkMl(e), 0) : 0, t = totals(entries);
  const before = entries.length || drinks ? null : lastMeal(meal, date);
  const total = !entries.length ? (date < today ? "Nothing logged" : "Nothing yet") : drinks ? [ml ? litres(ml) : "", t.kcal || !ml ? n0(t.kcal) + " kcal" : ""].filter(Boolean).join(", ") : n0(t.kcal) + " kcal, " + n0(t.protein) + " g protein";
  return (
    <Fold id={"meal-" + meal} area="food" icon={MEAL_ICON[meal]} name={name} total={tie(total)} empty={!entries.length} open={open} onToggle={onToggle} add={{ label: "Add to " + name.toLowerCase(), href: addTo(meal, date), testId: "add-" + meal }}>
      {entries.length > 0 && <div className="list tight">{entries.map((e) => (
        <button key={e.id} className="listrow" data-testid="food-entry" onClick={() => onEntry(e)}>
          <span><b>{e.name}</b><span className="dim">{[amountText(e.amount, e.unit), e.brand, e.estimated ? "estimate" : ""].filter(Boolean).join(", ")}</span></span><span>{n0(e.kcal)}</span></button>
      ))}</div>}
      {!entries.length && !before && !drinks && <p className="dim">Tap + to add what you had.</p>}
      {before && <button className="btn small" onClick={() => { logItems(before.entries, meal, date); toast("Added"); }}>Same as {relativeDate(before.date, today)}, {n0(totals(before.entries).kcal)} kcal</button>}
      {drinks && <div className="row"><button className="btn small" data-testid="water-250" onClick={() => addWater(date, 250)}>+ 250 ml water</button><button className="btn small" onClick={() => addWater(date, 500)}>+ 500 ml water</button></div>}
      {entries.length > 0 && <button className="btn quiet small lead" data-testid={"meal-" + meal + "-more"} onClick={onMeal}>Save, copy or delete {drinks ? "these" : "this meal"}</button>}
    </Fold>
  );
}

// ---------------- adding ----------------
type Showing = { k: "amount"; pick: FoodPick } | { k: "own"; food?: Food; barcode?: string; about?: string } | { k: "saved"; saved: SavedMeal } | { k: "scan" } | { k: "photo" } | { k: "quick" } | null;
/** What one tap on + adds: what you had last time, or one serving. */
const usual = (p: FoodPick) => p.last || (p.serving ? { amount: 1, unit: p.serving.name } : p.unit === "serving" ? { amount: 1, unit: "serving" } : null);

export function AddView({ arg }: { arg: string }) {
  useStore();
  const foods = useFoodList();
  const today = todayDate(), [m0, d0] = arg.split("@"), date = isDate(d0) ? d0 : today;
  const [meal, setMeal] = useState<Meal>(MEALS.find((m) => m.id === m0)?.id || mealAt(new Date().getHours()));
  const [typed, setTyped] = useState(""), [sheet, setSheet] = useState<Showing>(null), [added, setAdded] = useState<FoodEntry[]>([]);
  const [brands, setBrands] = useState<{ busy: boolean; found: FoodPick[]; say: string } | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => () => { if (!goingTo("food")) forget(); }, []);
  const [lost, setLost] = useState<{ say: string; barcode?: string } | null>(null);   // a barcode being looked up, or one that didn't work
  const tick = Store.getTick(), known = useMemo(() => ({ uses: usesSince(addDays(today, -60)), last: lastAmounts() }), [tick, today]);
  if (Store.needsStage2()) return <div className="view"><header className="top"><a className="iconbtn" href="#/food" aria-label="Back">{ICONS.back()}</a><h1>Add food</h1></header><UpdateNeeded /></div>;

  const remember = (p: FoodPick): FoodPick => (p.last ? p : { ...p, last: known.last(p.ref) });
  const search = typed.trim(), words = wordsOf(search), number = search.replace(/[\s-]/g, "");
  const found = search ? searchFoods(search, allFoods(), known.uses).map(remember) : recentFoods(Store.rows("food"), meal, findFood);
  const saved = Store.rows("meals").filter((m) => !search || words.every((w) => m.name.toLowerCase().includes(w))).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  const done = (es: FoodEntry[]) => { setAdded([...added, ...es]); setSheet(null); setTyped(""); setBrands(null); setLost(null); window.scrollTo(0, 0); };
  const undo = () => { const last = added[added.length - 1]; Store.dropRow("food", last); setAdded(added.slice(0, -1)); };
  const online = async () => {
    if (realBarcode(number)) return void barcode(number);
    setBrands({ busy: true, found: [], say: "" });
    try { const got = await searchBrands(search); setBrands({ busy: false, found: got, say: got.length ? "" : "Nothing found. Try fewer words, or scan the barcode." }); }
    catch (e) { setBrands({ busy: false, found: [], say: (e as Error).message }); }
  };
  const barcode = async (code: string) => {
    const mine = Store.rows("foods").find((f) => f.barcode && sameBarcode(f.barcode, code));
    if (mine) return setSheet({ k: "amount", pick: remember(pickOf(mine)) });
    setSheet(null); setLost({ say: "Looking up " + code + "…" });
    try {
      const p = await lookUp(code);
      setLost(null);
      setSheet(p ? { k: "amount", pick: p } : { k: "own", barcode: code, about: "Open Food Facts doesn't have that one yet. Photograph the label or type the numbers in, and it'll be there next time you scan it." });
    } catch (e) { setLost({ say: (e as Error).message, barcode: code }); }
  };
  const row = (p: FoodPick, i: number) => {
    const u = usual(p), n = u ? portion(p, u.amount, u.unit) : p;
    return (
      <div className="addrow" key={(p.ref || p.name) + i}>
        <button data-testid="food-row" onClick={() => setSheet({ k: "amount", pick: p })}><b>{p.name}</b><span className="dim">{[p.brand, u ? amountText(u.amount, u.unit) : "per " + nice(p.per) + " " + p.unit, n0(n.kcal) + " kcal" + (p.estimated ? ", estimate" : "")].filter(Boolean).join(", ")}</span></button>
        {u && <button className="iconbtn" aria-label={"Add " + amountText(u.amount, u.unit) + " " + p.name} data-testid="food-plus" onClick={() => { done([logFood(p, u.amount, u.unit, meal, date)]); toast("Added"); }}>{ICONS.plus()}</button>}
      </div>
    );
  };
  return (
    <div className="view adding">
      <header className="top"><a className="iconbtn" href={"#/food/" + date} aria-label="Back to Food">{ICONS.back()}</a>
        <label className="titlepick"><span>Add to</span><select value={meal} aria-label="Meal" data-testid="meal-pick" onChange={(e) => setMeal(e.target.value as Meal)}>{MEALS.map((m) => <option key={m.id} value={m.id}>{m.name.toLowerCase()}</option>)}</select></label>
        {date !== today && <span className="dim">{relativeDate(date, today)}</span>}</header>
      <form className="searchbar" role="search" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); if (search) void online(); }}>
        <TextBox search value={typed} placeholder="Search for a food" label="Search for a food" testId="food-search" onChange={(t) => { setTyped(t); setMore(false); setBrands(null); setLost(null); }} />
      </form>
      {!search && <div className="ways">
        <button className="btn" onClick={() => setSheet({ k: "scan" })}>{ICONS.scan()}Scan</button>
        <button className="btn" onClick={() => setSheet({ k: "photo" })}>{ICONS.camera()}Photo</button>
        <button className="btn" onClick={() => setSheet({ k: "quick" })}>{ICONS.bolt()}Quick add</button>
      </div>}
      {!search && meal === "drinks" && <div className="twoup">{[250, 500].map((ml) => <button key={ml} className="btn withicon" data-testid={"add-water-" + ml} onClick={() => { addWater(date, ml); toast(ml + " ml of water added"); }}>{ICONS.drink()}{ml} ml water</button>)}</div>}
      {lost && <div className="outcome" role="status"><p>{lost.say}</p>{lost.barcode && <div className="row"><button className="btn" onClick={() => void barcode(lost.barcode!)}>Try again</button><button className="btn" onClick={() => { setSheet({ k: "own", barcode: lost.barcode }); setLost(null); }}>Type it in</button></div>}</div>}
      {saved.length > 0 && <section><h3>Saved meals</h3><div>{saved.map((m) => (
        <div className="addrow" key={m.id}><button data-testid="saved-meal" onClick={() => setSheet({ k: "saved", saved: m })}><b>{m.name}</b><span className="dim">{m.items.length} {m.items.length === 1 ? "item" : "items"}, {n0(totals(m.items).kcal)} kcal</span></button>
          <button className="iconbtn" aria-label={"Add " + m.name} onClick={() => { done(logItems(m.items, meal, date)); toast("Added"); }}>{ICONS.plus()}</button></div>
      ))}</div></section>}
      {found.length > 0 ? <section>{!search && <h3>Recent</h3>}<div data-testid="results">{(more ? found : found.slice(0, FIRST)).map(row)}</div>{!more && found.length > FIRST && <button className="btn quiet small" onClick={() => setMore(true)}>Show more</button>}</section>
        : !search ? <p className="dim">Search for what you had, scan a barcode, or take a photo of your plate. What you add shows up here next time, one tap away.</p>
        : foods === "loading" ? <p className="dim">Loading the food list…</p> : foods === "failed" ? <p className="outcome">The food list couldn't load. Check your signal, then come back to this screen.</p> : !brands && <p className="dim">Nothing by that name in the everyday list.</p>}
      {search && <section>
        {!brands ? <button className="btn wide" data-testid="search-online" onClick={() => void online()}>{realBarcode(number) ? "Look up this barcode" : "Search shop-bought food"}</button>
          : <><h3>Shop-bought</h3>{brands.busy ? <p className="dim" role="status">Searching Open Food Facts…</p> : brands.say ? <><p className="outcome" role="status">{brands.say}</p><button className="btn" onClick={() => void online()}>Search again</button></> : <div data-testid="brand-results">{brands.found.map(remember).map(row)}</div>}</>}
        <button className="btn quiet wide" data-testid="own-food" onClick={() => setSheet({ k: "own" })}>Add your own food</button>
      </section>}
      <p className="dim credit">Everyday foods: UK government food table (CoFID 2021, Open Government Licence v3.0). Shop-bought: Open Food Facts, which anyone can edit, so check it looks right.</p>
      {added.length > 0 && <div className="finish addbar"><span><b>{added.length === 1 ? added[0].name : added.length + " added"}</b><span className="dim">{n0(totals(added).kcal)} kcal</span></span><button className="btn quiet" onClick={undo}>Undo</button><a className="btn primary" data-testid="add-done" href={"#/food/" + date}>Done</a></div>}
      {sheet?.k === "amount" && <AmountSheet pick={sheet.pick} meal={meal} date={date} onDone={(e) => done([e])} onEditFood={(food) => setSheet({ k: "own", food })} onClose={() => setSheet(null)} />}
      {sheet?.k === "own" && <OwnFoodSheet food={sheet.food} barcode={sheet.barcode} about={sheet.about} onSaved={(f) => setSheet(f && { k: "amount", pick: remember(pickOf(f)) })} onClose={() => setSheet(null)} />}
      {sheet?.k === "saved" && <SavedMealSheet saved={sheet.saved} meal={meal} date={date} onDone={done} onClose={() => setSheet(null)} />}
      {sheet?.k === "scan" && <Scanner onCode={(c) => void barcode(c)} onClose={() => setSheet(null)} />}
      {sheet?.k === "photo" && <PhotoSheet meal={meal} date={date} onDone={done} onClose={() => setSheet(null)} />}
      {sheet?.k === "quick" && <QuickAddSheet meal={meal} date={date} onDone={(e) => done([e])} onClose={() => setSheet(null)} />}
    </div>
  );
}
