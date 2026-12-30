/* Chart.tsx — lines and bars over dates, drawn the same way everywhere. Touch one, or use the
   arrow keys, and the figure above it changes to that day. */
import { useLayoutEffect, useRef, useState } from "react";
import { dateTicks, nearest, plain, ticks, type Point } from "../lib/charts";
import { addDays, dayDate, daysBetween } from "../lib/dates";

/** `dots` are the single readings behind a line that shows an average. `area` picks its colour: it
    takes that of the card it's in otherwise. */
export interface Line { name: string; points: Point[]; dots?: Point[]; area?: "train" | "food" | "rest" | "body" }
export interface Limit { value: number; name: string }
interface Props {
  /** What it shows, for anyone listening to the screen rather than looking at it. */
  label: string;
  lines?: Line[]; bars?: Line; limits?: Limit[];
  /** How many days each bar covers, starting from its date. */
  span?: number;
  from?: string; to?: string;
  /** A value in words ("82.4 kg"), and the shorter form up the side ("82"). */
  text?: (v: number) => string; axis?: (v: number) => string;
  /** The figure above the chart for a day: [the number, what it is]. */
  say?: (date: string) => [string, string];
  /** What to call a date, when each one stands for more than a day. */
  when?: (date: string) => string;
  /** Never zoom in closer than this, so a tiny change doesn't look like a cliff. */
  least?: number;
  whole?: boolean;
  /** Offer the same figures as a list. Leave out when there's a list on screen already. */
  list?: boolean;
  testId?: string;
}

const HIGH = 176, TOP = 10, FOOT = 24, RIGHT = 12;
const COLOURS = ["var(--c1)", "var(--c2)"];

export function Chart({ label, lines = [], bars, limits = [], span = 1, from, to, text = plain, axis, say, when = dayDate, least = 0, whole, list, testId }: Props) {
  const box = useRef<HTMLDivElement>(null), [wide, setWide] = useState(340), [picked, setPicked] = useState<string | null>(null);
  const series = [...(bars ? [bars] : []), ...lines], main = series.flatMap((s) => s.points), all = main.concat(series.flatMap((s) => s.dots || []));
  const dates = Array.from(new Set(main.map((p) => p.date))).sort();
  const plotted = dates.length > 1 || (!!dates.length && (!!bars || !!limits.length));   // one figure on its own needs no chart
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setWide(el.clientWidth || 340), watch = new ResizeObserver(fit);
    fit(); watch.observe(el);
    return () => watch.disconnect();
  }, [plotted]);

  const first = from || (all.length ? all.reduce((a, p) => (p.date < a ? p.date : a), all[0].date) : ""), last = to || (all.length ? all.reduce((a, p) => (p.date > a ? p.date : a), all[0].date) : "");
  const values = all.map((p) => p.value).concat(limits.map((l) => l.value));
  let lo = Math.min(...values), hi = Math.max(...values);
  if (bars) { lo = Math.min(0, lo); if (hi <= 0) hi = 1; }
  else { const pad = Math.max((hi - lo) * 0.08, (least - (hi - lo)) / 2, hi === lo ? Math.abs(hi) * 0.02 || 1 : 0); lo = Math.max(lo >= 0 ? 0 : -Infinity, lo - pad); hi += pad; }
  const ys = ticks(lo, hi, whole), short = axis || plain, left = Math.max(...ys.map((v) => short(v).length)) * 6.6 + 10;
  const days = daysBetween(first, last) + (bars ? span : 1), plotW = Math.max(40, wide - left - RIGHT), plotH = HIGH - TOP - FOOT;
  const x = (d: string, middle = 0.5) => left + (daysBetween(first, d) + middle) * plotW / days, y = (v: number) => TOP + (1 - (v - ys[0]) / (ys[ys.length - 1] - ys[0])) * plotH;
  const colour = (s: Line) => (s.area ? "var(--" + s.area + ")" : COLOURS[series.indexOf(s)]), on = (s: Line, d: string) => s.points.find((p) => p.date === d)?.value;

  if (!dates.length) return null;
  const day = picked && dates.includes(picked) ? picked : dates[dates.length - 1], at = dates.indexOf(day);
  const said: [string, string] = say ? say(day) : [series.length === 1 ? text(on(series[0], day)!) : "", when(day)];
  const midOf = (d: string) => x(d, bars ? span / 2 : 0.5), barW = Math.min(24, Math.max(1.5, plotW / days * span - 2));
  const point = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect(), into = Math.floor((e.clientX - r.left - left) / (plotW / days) - (bars ? span / 2 - 0.5 : 0));
    setPicked(nearest(dates, addDays(first, into)));
  };
  const step = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -dates.length, End: dates.length }[e.key];
    if (!by) return;
    e.preventDefault(); setPicked(dates[Math.max(0, Math.min(dates.length - 1, at + by))]);
  };
  const top = y(0), few = dates.length <= 12;
  /** How high a line is at that point across, or null where it isn't. */
  const heightAt = (s: Line, px: number) => {
    const i = s.points.findIndex((p) => midOf(p.date) >= px);
    if (i < 0 || !s.points.length || (i === 0 && midOf(s.points[0].date) > px + 6)) return null;
    const b = s.points[i], a = s.points[Math.max(0, i - 1)], xa = midOf(a.date), xb = midOf(b.date);
    return y(a.value) + (xb === xa ? 0 : (px - xa) / (xb - xa) * (y(b.value) - y(a.value)));
  };

  return (
    <figure className="chart" data-testid={testId}>
      <figcaption>
        {said[0] && <b className="bignum">{said[0].replace(/×/g, "x")}</b>}<span className="dim">{said[1]}</span>
        {series.length > 1 && <span className="keys">{series.map((s) => { const v = on(s, day); return <span key={s.name}><i style={{ background: colour(s) }} />{v != null && !say && <b>{text(v)}</b>} {v == null && !say ? s.name + ", no figure" : s.name}</span>; })}</span>}
      </figcaption>
      {plotted && <div ref={box} className="plot" tabIndex={0} role="slider" aria-label={label} aria-valuemin={1} aria-valuemax={dates.length} aria-valuenow={at + 1} aria-valuetext={[said.join(", "), ...(series.length > 1 && !say ? series.map((s) => { const v = on(s, day); return v == null ? "" : s.name + " " + text(v); }) : [])].filter(Boolean).join(", ")}
        onPointerDown={point} onPointerMove={point} onPointerLeave={(e) => { if (e.pointerType === "mouse") setPicked(null); }} onBlur={() => setPicked(null)} onKeyDown={step}>
        <svg width={wide} height={HIGH} viewBox={"0 0 " + wide + " " + HIGH} aria-hidden="true">
          {ys.map((v) => <g key={v}><line className="grid" x1={left} x2={wide - RIGHT} y1={y(v)} y2={y(v)} /><text x={left - 8} y={y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
          {dateTicks(first, last, plotW).map((t, i, ts) => <text key={t.date} x={ts.length < 2 ? x(t.date) : i === 0 && ts.length < 5 ? left : i === ts.length - 1 && ts.length < 5 ? wide - RIGHT : x(t.date)} y={HIGH - 6} textAnchor={ts.length < 2 || ts.length > 4 ? "middle" : i === 0 ? "start" : i === ts.length - 1 ? "end" : "middle"}>{t.text}</text>)}
          {bars && bars.points.map((p) => {
            const h = Math.abs(y(p.value) - top), r = Math.min(4, h, barW / 2), bx = midOf(p.date) - barW / 2, up = p.value >= 0;
            return h > 0 && <path key={p.date} className={"bar1" + (p.date === picked ? " on" : picked ? " off" : "")} fill={colour(bars)}
              d={up ? `M${bx} ${top}V${top - h + r}q0 ${-r} ${r} ${-r}h${barW - 2 * r}q${r} 0 ${r} ${r}V${top}z` : `M${bx} ${top}V${top + h - r}q0 ${r} ${r} ${r}h${barW - 2 * r}q${r} 0 ${r} ${-r}V${top}z`} />;
          })}
          {lines.map((s) => (s.dots || []).map((p, i) => <circle key={s.name + i} className="faint" cx={x(p.date)} cy={y(p.value)} r="2" />))}
          {limits.map((l) => <line key={l.name} className="limit" x1={left} x2={wide - RIGHT} y1={y(l.value)} y2={y(l.value)} />)}
          {picked && <line className="cross" x1={midOf(day)} x2={midOf(day)} y1={TOP} y2={HIGH - FOOT} />}
          {lines.map((s) => <polyline key={s.name} className="line" stroke={colour(s)} points={s.points.map((p) => midOf(p.date).toFixed(1) + "," + y(p.value).toFixed(1)).join(" ")} />)}
          {limits.map((l) => {
            // Its name goes wherever there's most room: above or below the line, at either end.
            const long = l.name.length * 6.4, places = [[left + 4, -10], [left + 4, 10], [wide - RIGHT - long, -10], [wide - RIGHT - long, 10]].map(([lx, up]) => {
              const mid = y(l.value) + up, under = bars ? bars.points.filter((p) => midOf(p.date) + barW / 2 > lx && midOf(p.date) - barW / 2 < lx + long).map((p) => Math.max(0, y(p.value) - mid - 7)) : [], room = lines.flatMap((s) => [0, 0.25, 0.5, 0.75, 1].map((f) => { const h = heightAt(s, lx + long * f); return h == null ? 60 : Math.abs(h - mid); }));
              return { lx, mid, room: Math.min(60, ...room, ...under) - (mid < TOP || mid > HIGH - FOOT - 4 ? 60 : 0) };
            }), best = places.reduce((a, b) => (b.room > a.room + 1 ? b : a));
            return <text key={l.name} className="limitname" x={best.lx} y={best.mid + 4}>{l.name}</text>;
          })}
          {lines.map((s) => s.points.filter((p, i) => p.date === day || few || (!picked && i === s.points.length - 1)).map((p) => <circle key={s.name + p.date} className="mark" fill={colour(s)} cx={midOf(p.date)} cy={y(p.value)} r={p.date === day ? 5.5 : 4} />))}
        </svg>
      </div>}
      {list && plotted && <details className="old"><summary>Show the numbers</summary>
        <div className="scroll"><table><thead><tr><th>Date</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead>
          <tbody>{[...dates].reverse().map((d) => <tr key={d}><td>{when(d)}</td>{series.map((s) => { const v = on(s, d); return <td key={s.name}>{v == null ? "" : text(v)}</td>; })}</tr>)}</tbody></table></div></details>}
    </figure>
  );
}
