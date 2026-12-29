/* poster.ts — draws the picture you share. It only draws what it's given. What's allowed on a
   picture is decided in data/share.ts. Sizes are in the picture's own pixels, 1080 across. */
import type { Muscle } from "./exercises";
import { BACK, FIGURE, FRONT, OUTLINE } from "./figure";

export type Shape = "story" | "post";
export type Look = "dark" | "yellow" | "photo";
export interface Figure { value: string; label: string }
export interface Line { name: string; value: string; best?: boolean }
export interface WeekDay { letter: string; sessions: { name: string; minutes: number }[] }
export interface MonthDay { n: number; count: number; later: boolean }
/** The muscles worked, each shaded 0 to 4, and the same in words. */
export interface Worked { shade: Partial<Record<Muscle, number>>; most: string }
export interface Poster {
  /** Top right: when it was. */
  when: string;
  /** A bar above the big words. */
  banner?: string;
  /** The big words, each line as wide as the picture. `name` can be broken over several lines. */
  name: string; big: string[];
  figures: Figure[]; lines: Line[];
  week?: WeekDay[]; month?: { gap: number; days: MonthDay[] };
  /** Can go in place of the list of lifts, the week or the month. */
  map?: Worked;
  note?: string;
}

/* Instagram puts its own buttons over the top and bottom of a story, so nothing goes there. */
export const SIZES: Record<Shape, { w: number; h: number; top: number; bottom: number }> = { story: { w: 1080, h: 1920, top: 256, bottom: 350 }, post: { w: 1080, h: 1350, top: 80, bottom: 84 } };
const W = 1080, SIDE = 80, WIDE = W - SIDE * 2, GAP = 24;
const INKS = {
  dark: { bg: "#0D1220", ink: "#F2F4FA", soft: "#A9B3CC", hot: "#FFE14D", onHot: "#14120A", block: "#202941", rule: "#2E3853", skin: "#28324D", rest: "#3A4666", shades: ["#7D7036", "#B09C3C", "#DEC445", "#FFE14D"] },
  yellow: { bg: "#FFE14D", ink: "#14120A", soft: "#4F4718", hot: "#14120A", onHot: "#FFE14D", block: "#EBC92E", rule: "#C9AB1F", skin: "#EBC92E", rest: "#D3B224", shades: ["#A38A20", "#6F5F1B", "#403713", "#14120A"] },
};
const bigFont = (px: number) => px + 'px Anton, "Arial Narrow", Impact, sans-serif';
const textFont = (px: number, weight = 600) => weight + " " + px + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

type Pen = CanvasRenderingContext2D;
const plain = (t: string) => t.replace(/×/g, "x");   // this font's × is too small to read
const inkWidth = (c: Pen, t: string) => { const m = c.measureText(t); return m.actualBoundingBoxLeft + m.actualBoundingBoxRight; };
const capHeight = (c: Pen) => c.measureText("H").actualBoundingBoxAscent;
/** The size at which these big words are exactly that wide. */
const sizeFor = (c: Pen, t: string, width: number) => { c.font = bigFont(100); return 100 * width / Math.max(1, inkWidth(c, t)); };
function box(c: Pen, x: number, y: number, w: number, h: number, r: number, fill: string) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  c.fillStyle = fill; c.beginPath(); c.moveTo(x + k, y); c.arcTo(x + w, y, x + w, y + h, k); c.arcTo(x + w, y + h, x, y + h, k); c.arcTo(x, y + h, x, y, k); c.arcTo(x, y, x + w, y, k); c.closePath(); c.fill();
}
/** Cut to fit, with … on the end. */
function cut(c: Pen, t: string, width: number): string {
  if (c.measureText(t).width <= width) return t;
  let s = t;
  while (s && c.measureText(s + "…").width > width) s = s.slice(0, -1);
  return s.trimEnd() + "…";
}
function wrap(c: Pen, t: string, width: number, most: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of t.split(/ +/)) { const next = line ? line + " " + word : word; if (line && c.measureText(next).width > width) { out.push(line); line = word; } else line = next; }
  if (line) out.push(line);
  return (out.length > most ? [...out.slice(0, most - 1), out.slice(most - 1).join(" ")] : out).map((l) => cut(c, l, width));
}
/** Every way to break a name over up to three lines. */
function breaks(name: string): string[][] {
  const w = name.split(/\s+/), out = [[w.join(" ")]];
  for (let i = 1; i < w.length; i++) { out.push([w.slice(0, i).join(" "), w.slice(i).join(" ")]); for (let j = i + 1; j < w.length; j++) out.push([w.slice(0, i).join(" "), w.slice(i, j).join(" "), w.slice(j).join(" ")]); }
  return out;
}

/** Big words stacked like a gig poster: every line the same width, whatever that makes its height.
    Takes the line breaks that fill the most space without one word dwarfing the rest. */
function stack(c: Pen, name: string, big: string[], wide: number, high: number) {
  let best: { lines: { t: string; px: number; cap: number }[]; h: number; area: number } | null = null;
  for (const b of breaks(name.toUpperCase())) {
    const at = (width: number) => [...b, ...big.map((x) => x.toUpperCase())].map((t) => { const px = sizeFor(c, t, width); c.font = bigFont(px); return { t, px, cap: capHeight(c) }; });
    const height = (l: { cap: number }[]) => l.reduce((n, x) => n + x.cap, 0) + GAP * (l.length - 1);
    let width = wide, lines = at(width);
    if (height(lines) > high) { const gaps = GAP * (lines.length - 1); width = wide * (high - gaps) / (height(lines) - gaps); lines = at(width); }
    const caps = lines.slice(0, b.length).map((l) => l.cap), area = width * height(lines) * Math.sqrt(Math.min(...caps) / Math.max(...caps));
    if (!best || area > best.area) best = { lines, h: height(lines), area };
  }
  return best!;
}

/** One part of the picture: how tall it is, the space under it, and how to draw it. */
interface Part { h: number; gap: number; draw: (y: number) => void }
const tall = (xs: Part[]) => xs.reduce((n, x) => n + x.h + x.gap, 0);

/** Draw it, and say what it says, for people who can't see it. `at` is which part of the photo
    to show: 0 = its left or top, 1 = its right or bottom. */
export function drawPoster(canvas: HTMLCanvasElement, p: Poster, o: { shape: Shape; look: Look; words?: string; extras?: Figure[]; photo?: CanvasImageSource & { width: number; height: number } | null; at?: number; map?: boolean }): string {
  const s = SIZES[o.shape], photo = o.look === "photo" ? o.photo : null, k = INKS[o.look === "yellow" ? "yellow" : "dark"], said: string[] = [], say = (...t: string[]) => { said.push(t.filter(Boolean).join(" ").replace(/\.$/, "")); };
  canvas.width = s.w; canvas.height = s.h;
  const c = canvas.getContext("2d")!, bottom = s.h - s.bottom, room = bottom - s.top - 54;
  const block = photo ? "rgba(32,41,65,.82)" : k.block, rule = photo ? "rgba(169,179,204,.4)" : k.rule, soft = photo ? "#D5DBEA" : k.soft, skin = photo ? "rgba(178,190,218,.36)" : k.skin, rest = photo ? "rgba(178,190,218,.26)" : k.rest;
  c.textBaseline = "alphabetic";
  const text = (t: string, x: number, y: number, fill: string, align: CanvasTextAlign = "left") => {
    if (photo && fill !== k.onHot) { c.shadowColor = "rgba(6,9,18,.55)"; c.shadowBlur = 20; }
    c.fillStyle = fill; c.textAlign = align; c.fillText(t, x, y);
    c.textAlign = "left"; c.shadowColor = "transparent"; c.shadowBlur = 0;   // measuring goes by the last alignment used
  };

  // ---- everything under the top line sits at the bottom, one part under another. With a photo
  // it's kept small, so you can see the photo. If it won't all fit, it's set again smaller, and
  // then without the note.
  const inks = { ...k, soft, block, rule, skin, rest, text };
  let parts: Part[] = [], words: string[] = [];
  for (const squeeze of [0, 1, 2]) { const l = layout(c, p, { words: o.words?.trim() || "", extras: o.extras || [], photo: !!photo, room, squeeze, map: !!o.map }, inks); parts = l.parts; words = l.said; if (l.fits) break; }
  let y = bottom - tall(parts) + parts[parts.length - 1].gap;

  // ---- the background
  c.fillStyle = k.bg; c.fillRect(0, 0, s.w, s.h);
  if (photo) {
    const by = Math.max(s.w / photo.width, s.h / photo.height), w = photo.width * by, h = photo.height * by, at = o.at ?? 0.5, head = (s.top + 70) / s.h, from = y / s.h;
    c.drawImage(photo, (s.w - w) * at, (s.h - h) * at, w, h);
    const shade = c.createLinearGradient(0, 0, 0, s.h), clear = head + 0.1;
    // Dark enough to read on at the top and from the first big word down, and clear in between.
    for (const [stop, a] of o.map && p.map ? [[0, 0.66], [head, 0.48], [clear, 0.06], [Math.max(clear + 0.01, from - 0.12), 0.1], [Math.max(clear + 0.02, from + 0.02), 0.6], [Math.max(clear + 0.03, from + 0.16), 0.82], [1, 0.95]] : [[0, 0.66], [head, 0.5], [head + 0.12, 0.1], [0.44, 0.16], [0.66, 0.76], [1, 0.95]]) shade.addColorStop(Math.min(1, stop), "rgba(13,18,32," + a + ")");
    c.fillStyle = shade; c.fillRect(0, 0, s.w, s.h);
  }

  // ---- the top line, then the parts
  c.font = bigFont(54); text("FAT2FIT", SIDE, s.top + 50, k.ink); say("FAT2FIT");
  c.font = textFont(34); text(p.when, W - SIDE, s.top + 48, soft, "right"); say(p.when);
  for (const x of parts) { x.draw(y); y += x.h + x.gap; }
  return [...said, ...words].join(". ") + ".";
}

/** Work out every part, from the big words down to your own words, and whether it all fits. */
function layout(c: Pen, p: Poster, o: { words: string; extras: Figure[]; photo: boolean; room: number; squeeze: number; map: boolean }, k: Inks): { parts: Part[]; said: string[]; fits: boolean } {
  const { photo, room, squeeze } = o, { text } = k, map = o.map ? p.map : undefined, lifts = map ? [] : p.lines, spans = !map && !!(p.week || p.month), foot: Part[] = [], said: string[] = [], say = (...t: string[]) => { said.push(t.filter(Boolean).join(" ").replace(/\.$/, "")); };
  const figures = (all: Figure[]) => {
    if (!all.length) return;
    const each = WIDE / Math.max(3, all.length), px = Math.min(squeeze ? 64 : photo ? 76 : 96, ...all.map((f) => sizeFor(c, f.value, each - 46))), small = all.length > 3 || squeeze ? 28 : 31, step = Math.round(small * 1.15);
    c.font = bigFont(px); const cap = capHeight(c); c.font = textFont(small, 500);
    const labels = all.map((f) => wrap(c, f.label.replace(/(down|up) (?=\d)/, "$1\u00a0").replace("heart rate", "heart\u00a0rate"), each - 24, 2)), deep = Math.max(...labels.map((l) => l.length));
    foot.push({ h: cap + 20 + step * deep, gap: squeeze ? 30 : 40, draw: (y) => all.forEach((f, i) => {
      const left = SIDE + each * i;
      c.font = bigFont(px); text(f.value, left + c.measureText(f.value).actualBoundingBoxLeft, y + cap, k.ink);
      c.font = textFont(small, 500); labels[i].forEach((l, n) => text(l, left, y + cap + 13 + small + n * step, k.soft));
    }) });
  };
  const all = [...p.figures, ...o.extras];
  if (map) { /* they go beside it */ } else if (all.length > 4) { figures(p.figures); figures(o.extras); } else figures(all);
  const atFigures = foot.length;   // the list of lifts goes after the figures, before any words
  /** `oneLine` lets it shrink a little rather than run on to a second line. */
  const words = (t: string, px: number, fill: string, oneLine = false) => {
    if (!t) return;
    c.font = textFont(px, 500); if (oneLine) { const w = c.measureText(t).width; if (w > WIDE && w * 27 / px <= WIDE) px = Math.floor(px * WIDE / w); c.font = textFont(px, 500); }
    const lines = wrap(c, t, WIDE, 3), step = Math.round(px * 1.32);
    foot.push({ h: lines.length * step - (step - px), gap: 36, draw: (y) => { c.font = textFont(px, 500); lines.forEach((l, i) => text(l, SIDE, y + px * 0.8 + i * step, fill)); } });
  };
  const note = map ? map.most + ". The muscle map is an estimate." : (squeeze < 2 && p.note) || "";
  words(note, map ? 30 : squeeze ? 30 : 34, k.soft, true); words(o.words, squeeze ? 38 : 44, k.ink);

  // How many of the lifts there's room for. A week or a month needs its chart first.
  const wide = photo ? WIDE * ((lifts.length || map) && !spans ? 0.8 : 0.6) : WIDE, below = tall(foot), ROW = 74;
  const monthRows = p.month ? Math.ceil((p.month.gap + p.month.days.length) / 7) : 0, chart = p.week ? 430 : p.month ? 48 + monthRows * 76 : 0, bigMost = photo || squeeze ? 130 : 250, bigLeast = photo ? 230 : 200;
  let rows = lifts;
  const fewer = (n: number) => { const chosen = [...lifts].sort((x, y) => Number(!!y.best) - Number(!!x.best)).slice(0, n); rows = lifts.filter((l) => chosen.includes(l)); };
  const deep = () => (rows.length ? (rows.length + (lifts.length > rows.length ? 0.7 : 0)) * (spans ? 78 : ROW) + 36 : 0);
  const most = spans ? (photo ? 0 : 3) : photo ? 3 : 7; if (rows.length > most) fewer(spans ? most : most - 1);
  while (rows.length > (spans ? 0 : 1) && room - below - deep() - 52 < (spans ? bigMost + chart + 72 : bigLeast)) fewer(rows.length - 1);
  const left = lifts.length - rows.length, more = rows.length && left ? 0.7 : 0;

  // ---- the big words: as big as the space allows
  const head: Part[] = [];
  let banner = 0;
  if (p.banner) {
    const t = p.banner.toUpperCase(), px = sizeFor(c, t, wide - 56); c.font = bigFont(px); const cap = capHeight(c); banner = cap + 44; say(p.banner);
    head.push({ h: banner, gap: GAP, draw: (y) => { box(c, SIDE, y, wide, banner, 12, k.hot); c.font = bigFont(px); text(t, SIDE + 28 + c.measureText(t).actualBoundingBoxLeft, y + 22 + cap, k.onHot); } });
  }
  const spare = room - below - (banner && banner + GAP) - 40, mapMost = photo ? 400 : all.length > 3 ? 480 : 620, forWords = map ? (photo ? (squeeze ? 170 : 220) : Math.max(180, Math.min(440, spare - mapMost - 116))) : spans ? bigMost : photo ? (rows.length ? bigLeast : Math.min(560, spare - 44)) : rows.length ? Math.max(bigLeast, Math.min(440, spare - deep() - 54)) : spare - 44;
  const t = stack(c, p.name, p.big, wide, forWords); for (const x of [p.name, ...p.big]) say(x);
  head.push({ h: t.h, gap: rows.length || spans || map ? 52 : 44, draw: (y) => { for (const l of t.lines) { c.font = bigFont(l.px); y += l.cap; text(l.t, SIDE + c.measureText(l.t).actualBoundingBoxLeft, y, k.ink); y += GAP; } } });
  for (const f of all) say(f.value, f.label);

  if (rows.length) {
    const high = spans ? 78 : photo ? ROW : Math.max(ROW, Math.min(104, (room - below - tall(head) - 36 - 30) / (rows.length + more))), px = Math.round(high * 0.47);
    for (const l of rows) say(l.name, l.value, l.best ? "personal best" : ""); if (left) say("and " + left + " more");
    const valueOf = (l: Line) => plain(l.value) + (l.best ? "  PB" : ""), padOf = (l: Line) => (l.best ? 24 : 0), spaceFor = (l: Line) => { c.font = bigFont(px); return WIDE - padOf(l) * 2 - c.measureText(valueOf(l)).width - 30; };
    // Names a bit too long shrink together. Any longer and they're cut.
    let small = Math.round(px * 0.92); for (const l of rows) { const space = spaceFor(l); c.font = textFont(small); small = Math.max(Math.round(px * 0.74), Math.min(small, Math.floor(small * space / c.measureText(l.name).width))); }
    foot.splice(atFigures, 0, { h: (rows.length + more) * high, gap: 36, draw: (y) => {
      rows.forEach((l, i) => {
        const top = y + i * high, mid = top + high / 2, pad = padOf(l), ink = l.best ? k.onHot : k.ink, space = spaceFor(l);
        if (l.best) box(c, SIDE, top + 4, WIDE, high - 8, 12, k.hot); else if (i && !rows[i - 1].best) { c.fillStyle = k.rule; c.fillRect(SIDE, top - 1, WIDE, 2); }
        c.font = bigFont(px); const base = mid + capHeight(c) / 2; text(valueOf(l), W - SIDE - pad, base, ink, "right");
        c.font = textFont(small); text(cut(c, l.name, space), SIDE + pad, base, ink);
      });
      if (more) { c.font = textFont(Math.round(px * 0.78), 500); text("and " + left + " more", SIDE, y + rows.length * high + high * 0.46, k.soft); }
    } });
  }
  for (const x of [note, o.words]) if (x) say(x);

  const parts = [...head, ...foot], under = room - tall(parts) + parts[parts.length - 1].gap;   // what's left under the top line
  if (map) {
    const h = Math.min(mapMost, under - 100);   // its own gap, and some air under the top line
    parts.splice(head.length, 0, mapPart(c, all, map, Math.max(240, h), k, photo));
    return { parts, said, fits: h >= 300 };
  }
  if (!spans) return { parts, said, fits: under >= 0 };
  const h = Math.min(photo ? (p.week ? 330 : 420) : p.week ? 660 : 780, under - 100);
  parts.splice(head.length, 0, { gap: 48, ...(p.week ? weekPart(c, p.week, h, k) : monthPart(c, p.month!, h, k)) });
  return { parts, said, fits: h >= (p.week ? 320 : 48 + monthRows * 58) };
}

/** The muscles worked, front and back, on the right, with the figures down the left. */
function mapPart(c: Pen, all: Figure[], map: Worked, h: number, k: Inks, photo: boolean): Part {
  const by = h / FIGURE.height, one = FIGURE.half * 2 * by, apart = 20 * by, mapX = W - SIDE - one * 2 - apart, room = mapX - SIDE - 36;
  const cols = all.length > 3 ? 2 : 1, rows = Math.ceil(all.length / cols), each = (room - (cols - 1) * 20) / cols, small = photo ? 30 : 32, step = Math.round(small * 1.15);
  c.font = textFont(small, 500);
  const labels = all.map((f) => wrap(c, f.label.replace(/(down|up) (?=\d)/, "$1\u00a0").replace("heart rate", "heart\u00a0rate"), each, 2)), deep = Array.from({ length: rows }, (_, r) => Math.max(...labels.slice(r * cols, r * cols + cols).map((l) => l.length)));
  let px = Math.min(photo ? 104 : 150, ...all.map((f) => sizeFor(c, f.value, each - 8))), cap = 0, need = 0;
  for (;; px *= 0.94) { c.font = bigFont(px); cap = capHeight(c); need = deep.reduce((n, d) => n + cap + 14 + step * d, 0); if (need + (rows - 1) * 22 <= h || px < 44) break; }
  const gap = rows > 1 ? Math.min(photo ? 46 : 70, (h - need) / (rows - 1)) : 0;
  return { h, gap: 40, draw: (y) => {
    let top = y + (h - need - gap * (rows - 1)) / 2;
    for (let r = 0; r < rows; r++) {
      all.slice(r * cols, r * cols + cols).forEach((f, i) => {
        const x = SIDE + i * (each + 20), n = r * cols + i;
        c.font = bigFont(px); k.text(f.value, x + c.measureText(f.value).actualBoundingBoxLeft, top + cap, k.ink);
        c.font = textFont(small, 500); labels[n].forEach((l, j) => k.text(l, x, top + cap + 8 + small + j * step, k.soft));
      });
      top += cap + 14 + step * deep[r] + gap;
    }
    // Both halves in one go, or a faint line shows down the middle of the body.
    const flip = new DOMMatrix([-1, 0, 0, 1, 0, 0]), whole = (d: string) => { const half = new Path2D(d), both = new Path2D(d); both.addPath(half, flip); return both; };
    [FRONT, BACK].forEach((side, i) => {
      c.save(); c.translate(mapX + i * (one + apart) + one / 2, y); c.scale(by, by);
      c.fillStyle = k.skin; c.fill(whole(OUTLINE));
      for (const [m, d] of Object.entries(side) as [Muscle, string][]) {
        const muscle = whole(d), level = map.shade[m] || 0;
        c.fillStyle = level ? k.shades[level - 1] : k.rest; c.fill(muscle);
      }
      c.restore();
    });
  } };
}

type Inks = { ink: string; soft: string; hot: string; onHot: string; block: string; rule: string; skin: string; rest: string; shades: string[]; text: (t: string, x: number, y: number, fill: string, align?: CanvasTextAlign) => void };
const COL = (WIDE - 6 * 14) / 7;
/** A name to run up a column: over one, two or three lines, whichever is biggest. */
function upright(c: Pen, name: string, long: number) {
  c.font = bigFont(100); const cap = capHeight(c) / 100;
  return breaks(name.toUpperCase()).map((lines) => ({ lines, px: Math.min(62, (COL - 26) / (cap * (lines.length * 1.24 - 0.24)), ...lines.map((l) => sizeFor(c, l, long - 32))) })).reduce((a, b) => (b.px * (1.1 - b.lines.length * 0.1) > a.px * (1.1 - a.lines.length * 0.1) ? b : a));
}
/** Seven columns, as tall as the time you trained, with each session's name running up its own. */
function weekPart(c: Pen, days: WeekDay[], h: number, k: Inks) {
  const LETTERS = 56, TOP = 46, high = h - LETTERS - TOP, least = Math.min(150, high * 0.4), most = Math.max(75, ...days.map((d) => d.sessions.reduce((n, s) => n + s.minutes, 0)));
  return { h, draw: (y: number) => days.forEach((d, i) => {
    const x = SIDE + i * (COL + 14), mid = x + COL / 2, floor = y + h - LETTERS, total = d.sessions.reduce((n, s) => n + s.minutes, 0);
    c.font = textFont(34); k.text(d.letter, mid, y + h - 8, d.sessions.length ? k.ink : k.soft, "center");
    if (!d.sessions.length) return box(c, x, floor - 12, COL, 12, 6, k.rule);
    const each = d.sessions.map((s) => Math.max(least, s.minutes / most * high)), by = Math.min(1, high / each.reduce((a, b) => a + b, 0));
    let base = floor;
    d.sessions.forEach((s, j) => {
      const full = each[j] * by, foot = j ? 8 : 0, name = upright(c, s.name, full - foot);
      box(c, x, base - full, COL, full - foot, 12, k.hot);
      if (name.px >= 19) {
        c.save(); c.font = bigFont(name.px); c.translate(mid, base - foot - 16); c.rotate(-Math.PI / 2);
        const cap = capHeight(c), step = cap * 1.24, top = -(cap + step * (name.lines.length - 1)) / 2;
        name.lines.forEach((l, n) => k.text(l, c.measureText(l).actualBoundingBoxLeft, top + cap + n * step, k.onHot)); c.restore();
      }
      base -= full;
    });
    if (total) { c.font = textFont(30); k.text(total + " min", mid, base - 16, k.ink, "center"); }
  }) };
}
/** The month as a calendar, with the days you trained lit up. */
function monthPart(c: Pen, m: NonNullable<Poster["month"]>, h: number, k: Inks) {
  const rows = Math.ceil((m.gap + m.days.length) / 7), HEAD = 48, high = Math.min(COL, (h - HEAD + 14) / rows - 14);
  return { h: HEAD + rows * (high + 14) - 14, draw: (y: number) => {
    c.font = textFont(30); "MTWTFSS".split("").forEach((l, i) => k.text(l, SIDE + i * (COL + 14) + COL / 2, y + 26, k.soft, "center"));
    m.days.forEach((d, i) => {
      const at = m.gap + i, x = SIDE + (at % 7) * (COL + 14), top = y + HEAD + Math.floor(at / 7) * (high + 14);
      if (d.later) { c.strokeStyle = k.rule; c.lineWidth = 3; c.strokeRect(x + 2, top + 2, COL - 4, high - 4); } else box(c, x, top, COL, high, 12, d.count ? k.hot : k.block);
      c.font = bigFont(Math.min(46, high * 0.5)); k.text(String(d.n), x + COL / 2, top + high / 2 + capHeight(c) / 2, d.count ? k.onHot : k.soft, "center");
      if (d.count > 1) { c.font = textFont(24); k.text("×" + d.count, x + COL - 10, top + 28, k.onHot, "right"); }
    });
  } };
}

/** The fonts have to be there before anything's drawn, or the picture gets plain ones. */
export const fontsReady = (words: string) => Promise.all([document.fonts.load(bigFont(100), words || "A"), document.fonts.ready]).catch(() => {});
