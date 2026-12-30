/* grid.ts — where widgets sit. Two columns: a wide one takes a whole row, two small ones share a
   row, and a small one with no partner stretches across. Pure functions, so dragging one to a new
   place is the same sums every time and never flickers between two answers. */
export interface Box { id: string; wide: boolean; h: number }
export interface Place { x: number; y: number; w: number; h: number }

/** The small ones with nobody beside them. */
export function alone(list: { id: string; wide: boolean }[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < list.length; i++) if (!list[i].wide) { if (list[i + 1] && !list[i + 1].wide) i++; else out.add(list[i].id); }
  return out;
}
export function layOut(list: Box[], width: number, gap: number): Map<string, Place> {
  const out = new Map<string, Place>(), half = (width - gap) / 2;
  let y = 0;
  for (let i = 0; i < list.length; i++) {
    const a = list[i], b = list[i + 1];
    if (!a.wide && b && !b.wide) {
      const h = Math.max(a.h, b.h);
      out.set(a.id, { x: 0, y, w: half, h }); out.set(b.id, { x: half + gap, y, w: half, h });
      y += h + gap; i++;
    } else { out.set(a.id, { x: 0, y, w: width, h: a.h }); y += a.h + gap; }
  }
  return out;
}
/** The order that puts this one nearest to where it's being held. `at` = the middle of it. */
export function dropAt(list: Box[], id: string, at: { x: number; y: number }, width: number, gap: number): string[] {
  const me = list.find((b) => b.id === id), rest = list.filter((b) => b.id !== id);
  if (!me) return list.map((b) => b.id);
  let best = Infinity, order = list;
  for (let i = 0; i <= rest.length; i++) {
    const next = [...rest.slice(0, i), me, ...rest.slice(i)], p = layOut(next, width, gap).get(id)!, off = Math.hypot(p.x + p.w / 2 - at.x, p.y + p.h / 2 - at.y);
    if (off < best - 0.5) { best = off; order = next; }
  }
  return order.map((b) => b.id);
}
