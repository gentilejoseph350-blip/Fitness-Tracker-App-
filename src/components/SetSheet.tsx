/* Everything about one set that isn't its numbers: a note, how it felt, and delete. */
import * as Store from "../data/store";
import { Choice, Sheet } from "./common";
import type { PlanItem } from "../lib/plan";
import { setsText, type Effort } from "../lib/training";

const TYPE_DELAY = 700;
export const EFFORTS: { v: Effort; text: string }[] = [{ v: "easy", text: "Easy" }, { v: "solid", text: "Solid" }, { v: "grind", text: "A grind" }];

export function SetSheet({ w, item, index, onRemoveBlank, onDeleted, onClose }: { w: Store.Workout; item: PlanItem; index: number; onRemoveBlank?: () => void; onDeleted: () => void; onClose: () => void }) {
  const e = Store.setAt(w, item.name, index), n = index + 1;
  const filled = !!e && (e.done || !!e.weight.trim() || !!e.amount.trim() || !!e.note.trim());
  const what = e && setsText([{ weight: e.weight.trim() ? Number(e.weight.replace(",", ".")) : null, amount: e.amount.trim() ? Number(e.amount) : null, effort: null }], item.load);
  const remove = () => {
    if (!filled) { onRemoveBlank?.(); if (e) Store.deleteSet(w, item.name, index); onClose(); return; }
    if (!confirm("Delete set " + n + " of " + item.name + (what && what !== "✓" ? " (" + what + ")" : "") + "? This can't be undone.")) return;
    Store.deleteSet(w, item.name, index);
    onDeleted(); onClose();
  };
  return (
    <Sheet title={item.name + ", set " + n} onClose={onClose}>
      {Store.needsStage1() ? <p className="dim">Notes on sets start working once you've run the database update on the Today screen.</p> : <>
        <label className="label" htmlFor="set-note">Note on this set</label>
        <textarea id="set-note" className="field" rows={3} maxLength={1000} placeholder="Grip, pain, form, anything" value={e?.note || ""} data-testid="set-note" onChange={(x) => Store.editSet(w, item, index, { note: x.target.value }, TYPE_DELAY)} />
      </>}
      {e?.done && <><p className="label">How it felt</p><Choice label={"How set " + n + " felt"} value={e.effort} options={EFFORTS} onChange={(v) => Store.editSet(w, item, index, { effort: e.effort === v ? null : v })} /></>}
      <button className="btn primary wide" onClick={onClose}>Done</button>
      {(filled || onRemoveBlank) && <button className="btn danger wide" data-testid="set-delete" onClick={remove}>{filled ? "Delete this set" : "Remove this empty set"}</button>}
    </Sheet>
  );
}
