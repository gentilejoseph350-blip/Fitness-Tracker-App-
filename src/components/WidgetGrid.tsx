/* WidgetGrid.tsx — widgets you can move about like the ones on a phone. Press and hold one to pick
   it up, drag it where you want it, and let go. While you're arranging, each has a button to take
   it off. What's inside them works as normal the rest of the time.

   A finger that moves straight away is scrolling, so nothing happens until it's been held still
   for a moment. From then on the page is told not to scroll, and it follows the finger. While one
   is held, only CSS moves the others: an iPhone can lose a touch whose own element is moved about
   in the page. The real order changes once it's been let go. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { alone, dropAt, type Box } from "../lib/grid";
import { ICONS } from "./common";

export interface WidgetItem { id: string; name: string; wide: boolean; /** When it turns up, for one with nothing to show today. */ when?: string; node: React.ReactNode }
const GAP = 12, HOLD = 420, HOLD_AGAIN = 170, SLIP = 9;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
interface Held { id: string; ghost: HTMLElement; dx: number; dy: number; w: number; h: number; x: number; y: number; boxes: Box[]; frame: number }

export function WidgetGrid({ items, editing, locked, onEdit, onOrder, onRemove }: { items: WidgetItem[]; editing: boolean; /** There's nowhere to save an order yet. */ locked?: boolean; onEdit: () => void; onOrder: (ids: string[]) => void; onRemove: (id: string) => void }) {
  const grid = useRef<HTMLDivElement>(null), [order, setOrder] = useState<string[] | null>(null), [lifted, setLifted] = useState<string | null>(null), [bare, setBare] = useState("");
  const now = useRef({ items, editing, locked, onEdit, onOrder, order }); now.current = { items, editing, locked, onEdit, onOrder, order };
  const shown = order ? order.flatMap((id) => items.find((i) => i.id === id) || []) : items, empty = new Set(bare.split(" "));
  const full = alone(shown.filter((i) => editing || !empty.has(i.id)));

  // A part with nothing to say draws nothing. It takes no room, unless you're arranging.
  const cards = () => [...(grid.current?.children || [])] as HTMLElement[], places = useRef(new Map<string, [number, number]>());
  useLayoutEffect(() => {
    const none = cards().filter((c) => !c.querySelector(".inside")?.childElementCount).map((c) => c.dataset.id).join(" ");
    if (none !== bare) setBare(none);
    // The others slide to their new places instead of jumping.
    const was = places.current, next = new Map(cards().map((c) => [c.dataset.id!, [c.offsetLeft, c.offsetTop] as [number, number]]));
    if (lifted && !still()) for (const c of cards()) { const a = was.get(c.dataset.id!), b = next.get(c.dataset.id!)!; if (a && (a[0] !== b[0] || a[1] !== b[1])) c.animate([{ transform: `translate(${a[0] - b[0]}px,${a[1] - b[1]}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" }); }
    places.current = next;
  });

  useEffect(() => {
    const el = grid.current!;
    let press: { card: HTMLElement; x: number; y: number; timer: number } | null = null, held: Held | null = null, swallow = 0;
    const letGo = () => { if (press) clearTimeout(press.timer); press = null; };
    const follow = () => { if (held) held.ghost.style.transform = `translate(${held.x - held.dx}px,${held.y - held.dy}px) scale(1.03)`; };
    const place = () => {
      if (!held) return;
      const r = el.getBoundingClientRect(), ids = now.current.order || now.current.items.map((i) => i.id), boxes = ids.flatMap((id) => held!.boxes.find((b) => b.id === id) || []);
      const next = dropAt(boxes, held.id, { x: held.x - held.dx + held.w / 2 - r.left, y: held.y - held.dy + held.h / 2 - r.top }, r.width, GAP);
      if (next.join() !== ids.join()) flushSync(() => setOrder(next));
    };
    // Held near the top or bottom of the screen, the page moves along underneath.
    const roll = () => {
      if (!held) return;
      const low = innerHeight - 130, by = held.y < 110 ? (held.y - 110) / 10 : held.y > low ? (held.y - low) / 10 : 0;
      if (by) { const had = scrollY; scrollBy(0, by); if (scrollY !== had) place(); }
      held.frame = requestAnimationFrame(roll);
    };
    const lift = () => {
      if (!press) return;
      const { card, x, y } = press, before = card.getBoundingClientRect(), id = card.dataset.id!;
      const ghost = card.cloneNode(true) as HTMLElement;
      letGo();
      // Arranging shows every widget, so things can shift. Keep this one under the finger.
      flushSync(() => { if (!now.current.editing) now.current.onEdit(); setLifted(id); });
      scrollBy(0, card.getBoundingClientRect().top - before.top);
      ghost.classList.add("ghost"); ghost.removeAttribute("data-testid"); ghost.setAttribute("aria-hidden", "true"); ghost.style.width = before.width + "px"; ghost.style.height = before.height + "px";
      el.parentElement!.append(ghost);
      held = { id, ghost, dx: x - before.left, dy: y - before.top, w: before.width, h: before.height, x, y, boxes: cards().map((c) => ({ id: c.dataset.id!, wide: !!now.current.items.find((i) => i.id === c.dataset.id)?.wide, h: c.offsetHeight })), frame: 0 };
      navigator.vibrate?.(12); follow(); held.frame = requestAnimationFrame(roll);
    };
    const drop = () => {
      if (!held) return;
      const h = held, card = cards().find((c) => c.dataset.id === h.id), order = now.current.order;
      held = null; cancelAnimationFrame(h.frame); swallow = performance.now() + 350;
      const done = () => { h.ghost.remove(); setLifted(null); };
      if (order) now.current.onOrder(order);
      setOrder(null);
      const to = card?.getBoundingClientRect();
      if (!to || still()) return done();
      h.ghost.animate([{ transform: h.ghost.style.transform }, { transform: `translate(${to.left}px,${to.top}px)` }], { duration: 180, easing: "ease-out", fill: "forwards" }).finished.then(done, done);
    };
    const down = (e: PointerEvent) => {
      const at = e.target as HTMLElement, card = at.closest<HTMLElement>(".widget");
      // A panel opened from a widget is inside it as far as the page is concerned.
      if (!e.isPrimary || e.button || held || now.current.locked || !card || card.parentElement !== el || at.closest("dialog, input, textarea, select, .takeoff")) return;
      press = { card, x: e.clientX, y: e.clientY, timer: window.setTimeout(lift, now.current.editing ? HOLD_AGAIN : HOLD) };
    };
    const move = (e: PointerEvent) => {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLIP) letGo();
      if (held && e.isPrimary) { held.x = e.clientX; held.y = e.clientY; follow(); place(); }
    };
    const up = () => { letGo(); drop(); };
    const hold = (e: Event) => { if ((held || press) && e.cancelable && (held || e.type === "contextmenu")) e.preventDefault(); };
    // Letting go can count as a click on what was dragged, which would open it.
    const click = (e: Event) => { if (performance.now() < swallow && !(e.target as HTMLElement).closest(".takeoff")) { e.preventDefault(); e.stopPropagation(); } };
    const noDrag = (e: Event) => { if (!(e.target as HTMLElement).closest?.("dialog")) e.preventDefault(); };
    el.addEventListener("pointerdown", down); el.addEventListener("click", click, true); el.addEventListener("dragstart", noDrag); el.addEventListener("contextmenu", hold);
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up); document.addEventListener("touchmove", hold, { passive: false });
    return () => {
      letGo(); if (held) { cancelAnimationFrame(held.frame); held.ghost.remove(); }
      el.removeEventListener("pointerdown", down); el.removeEventListener("click", click, true); el.removeEventListener("dragstart", noDrag); el.removeEventListener("contextmenu", hold);
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); document.removeEventListener("touchmove", hold);
    };
  }, []);

  return (
    <div className={"widgets" + (editing ? " editing" : "")} ref={grid}>
      {items.map((i) => (
        <div key={i.id} style={order ? { order: order.indexOf(i.id) } : undefined} className={"widget" + (i.wide || full.has(i.id) ? " wide" : "") + (i.id === lifted ? " lifted" : "") + (empty.has(i.id) ? " bare" : "")} data-id={i.id} data-testid={"widget-" + i.id}>
          <div className="inside" {...(editing ? ({ inert: "" } as object) : {})}>{i.node}</div>
          {editing && empty.has(i.id) && <p className="later"><b>{i.name}</b>{i.when || "Nothing to show just now."}</p>}
          {editing && <button type="button" className="takeoff" aria-label={"Take off " + i.name} data-testid={"takeoff-" + i.id} onClick={() => onRemove(i.id)}>{ICONS.minus()}</button>}
        </div>
      ))}
    </div>
  );
}
