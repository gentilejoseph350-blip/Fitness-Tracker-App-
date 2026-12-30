/* What you could eat next: the best few inside its section on the Food tab, and the rest a tap
   away. Tap one to see what's in it, or + to put it straight in the diary. The choosing is in
   lib/mealIdeas.ts. */
import { useState } from "react";
import { addIdea, forgetNotForMe, ideasFor, notForMe, type Ideas as Found } from "../data/mealIdeas";
import { amountText, totals } from "../lib/food";
import { roomShort, WHEN, type Idea, type When } from "../lib/mealIdeas";
import { relativeDate } from "../lib/dates";
import { Choice, ICONS, Sheet, tie, toast } from "./common";
import { Fold } from "./Fold";
import { Numbers } from "./FoodSheets";

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB"), SHOWN = 3;
const NAME: Record<When, string> = { breakfast: "breakfast", lunch: "lunch", dinner: "dinner", snacks: "a snack" }, INTO: Record<When, string> = { ...NAME, snacks: "snacks" };
/** Why it's on the list. */
function reason(i: Idea, today: string): string {
  if (i.from === "new") return i.known >= 0.5 ? "Mostly foods you log" : "A new idea";
  const had = i.times > 1 ? "had " + (i.times === 2 ? "twice" : i.times + " times") : i.last ? "had " + (relativeDate(i.last, today) === "yesterday" ? "yesterday" : "on " + relativeDate(i.last, today)) : "";
  return i.from === "saved" ? "Your saved meal" + (had ? ", " + had : "") : had.replace(/^h/, "H");
}
/** How much of it, for a food on its own. */
const howMuch = (i: Idea) => { const [x] = i.items, much = i.items.length === 1 && i.from !== "saved" && x.unit !== "serving" ? amountText(x.amount, x.unit) : ""; return much && much + ", "; };
const add = (i: Idea, when: When, today: string) => { const { undo } = addIdea(i, when, today); toast("Added to " + INTO[when], undo); };

function Row({ i, when, today, onOpen, onAdded }: { i: Idea; when: When; today: string; onOpen: () => void; onAdded?: () => void }) {
  return (
    <div className="addrow" data-testid="idea">
      <button onClick={onOpen}><b>{i.name}</b><span className="dim">{howMuch(i)}{n0(i.kcal)} kcal, {i.protein} g protein. {reason(i, today)}</span></button>
      <button className="iconbtn" aria-label={"Add " + i.name + " to " + INTO[when]} data-testid="idea-add" onClick={() => { add(i, when, today); onAdded?.(); }}>{ICONS.plus()}</button>
    </div>
  );
}
function One({ i, when, today, left, onAll, onClose }: { i: Idea; when: When; today: string; left: Found["left"]; onAll: () => void; onClose: () => void }) {
  const kcal = left.kcal - i.kcal, protein = Math.max(0, Math.round(left.protein - i.protein));
  return (
    <Sheet title={i.name} onClose={onClose}>
      <div className="list tight">{i.items.map((x, n) => <div className="listrow" key={n}><span><b>{x.name}</b><span className="dim">{amountText(x.amount, x.unit)}</span></span><span>{n0(x.kcal)}</span></div>)}</div>
      <Numbers n={totals(i.items)} />
      <p className="dim">{tie("Leaves " + n0(Math.max(0, kcal)) + " kcal" + (protein ? " and " + protein + " g of protein" : ", with your protein done") + " for the rest of today. You can change any amount once it's in your diary.")}</p>
      <button className="btn primary big wide" data-testid="idea-save" onClick={() => { add(i, when, today); onClose(); }}>Add to {INTO[when]}</button>
      <div className="row"><button className="btn quiet" onClick={onAll}>More ideas</button><button className="btn quiet" data-testid="idea-no" onClick={() => { notForMe(i.id); onAll(); }}>Don't suggest this</button></div>
    </Sheet>
  );
}

/** On the Food tab for today: nothing at all until there's a target to go by. */
export function MealIdeas({ today, unfolded, onToggle }: { today: string; unfolded: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState<Idea | "all" | null>(null), [asked, setAsked] = useState<When | undefined>(), hour = new Date().getHours();
  const next = ideasFor(today, hour), now = open && asked ? ideasFor(today, hour, asked) : next;
  if (!next || !now) return null;
  const close = () => { setOpen(null); setAsked(undefined); }, room = n0(next.left.kcal) + " kcal" + (next.left.protein >= 5 ? " and " + n0(next.left.protein) + " g of protein" : "") + " left";
  return (
    <>
      <Fold id="ideas" area="food" icon="bulb" name="What you could eat" total={tie(roomShort(next.left))} open={unfolded} onToggle={onToggle} add={{ label: "Choose something to eat", onClick: () => setOpen("all"), testId: "all-ideas" }}>
        <p className="dim">{next.say || "These fit for " + NAME[next.when] + "."}</p>
        {next.ideas.length > 0 && <div>{next.ideas.slice(0, SHOWN).map((i) => <Row key={i.id} i={i} when={next.when} today={today} onOpen={() => setOpen(i)} />)}</div>}
        <button className="btn quiet small lead" data-testid="more-ideas" onClick={() => setOpen("all")}>{next.ideas.length ? "More ideas" : "Ideas for another meal"}</button>
      </Fold>
      {open === "all" && <Sheet title="What you could eat" onClose={close}>
        <Choice label="For" value={now.when} options={WHEN.map((w) => ({ v: w, text: w === "snacks" ? "Snack" : w[0].toUpperCase() + w.slice(1) }))} onChange={setAsked} />
        <p className="dim">{now.say || tie("These fit the " + room + " today" + (now.when === "breakfast" || now.when === "lunch" ? ", with room for later." : "."))}</p>
        {now.ideas.length ? <div>{now.ideas.map((i) => <Row key={i.id} i={i} when={now.when} today={today} onOpen={() => setOpen(i)} onAdded={close} />)}</div> : <p>Nothing fits what's left. Try a snack.</p>}
        <p className="dim">Meals you've saved or had before come first. New ideas use ordinary portions of everyday foods.{now.hidden > 0 && <> <button className="link" onClick={forgetNotForMe}>Bring back the {now.hidden === 1 ? "one" : now.hidden} you've hidden</button></>}</p>
      </Sheet>}
      {open && open !== "all" && <One i={open} when={now.when} today={today} left={now.left} onAll={() => setOpen("all")} onClose={close} />}
    </>
  );
}
