/* Photos and PDFs sent to be read: what's allowed, how they're handed to Claude, and the most
   they could cost. They're passed on and forgotten. Nothing here keeps them. */
import { constants, inflateSync } from "node:zlib";
import { fail } from "./login.js";

const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const MAX_CHARS = 4300000;   // Vercel turns away anything over 4.5 MB
/* The most tokens each can count for. Our photos are at most 1,600 pixels. Each page of a PDF
   counts as a picture of the page and the words on it. */
const PHOTO = 5000, PAGE = 8000;
export const MOST_PAGES = 20;

export const isPdf = (f) => f.type === "application/pdf";
export const nameOf = (f) => String(f?.name || "").replace(/[<>"\r\n]/g, " ").trim().slice(0, 80);
/** Check the photos and PDFs the app sent. null if any of them isn't usable. */
export function readFiles(files, most = 4) {
  if (!Array.isArray(files) || files.length > most) return null;
  const out = files.map((f) => ({ type: String(f?.type), data: String(f?.data || ""), name: nameOf(f) }));
  return out.some((f) => !TYPES.includes(f.type) || !/^[A-Za-z0-9+/]+={0,2}$/.test(f.data)) || out.reduce((n, f) => n + f.data.length, 0) > MAX_CHARS ? null : out;
}
/** A file the way Claude takes it. */
export const block = (f) => ({ type: isPdf(f) ? "document" : "image", source: { type: "base64", media_type: f.type, data: f.data } });

/** How many pages a PDF has, by counting them in the file. If they can't be seen, a guess on the high side. */
export function pagesIn(data) {
  const bytes = Buffer.from(data, "base64"), all = bytes.toString("latin1"), count = (t) => (t.match(/\/Type\s*\/Page(?![A-Za-z])/g) || []).length;
  let n = count(all);
  for (const m of all.matchAll(/\/Type\s*\/ObjStm/g)) {   // newer PDFs keep the list of pages squeezed up inside
    const start = all.indexOf("stream", m.index) + 6, from = start + (all[start] === "\r" ? 2 : 1), to = all.indexOf("endstream", from);
    if (start < 6 || to < 0) break;
    try { n += count(inflateSync(bytes.subarray(from, to), { finishFlush: constants.Z_SYNC_FLUSH, maxOutputLength: 2e7 }).toString("latin1")); } catch { /* not one we can open */ }
  }
  return n || Math.ceil(bytes.length / 1500);
}
/** The most tokens these could count for, or `no`: the answer to send if there's too much. */
export function weigh(files) {
  let tokens = 0;
  for (const f of files) {
    const pages = isPdf(f) ? pagesIn(f.data) : 0;
    if (pages > MOST_PAGES) return { no: fail(400, "too_long", "That PDF is too long to read in one go. The most is " + MOST_PAGES + " pages. Take screenshots of the pages you need instead.") };
    tokens += pages ? pages * PAGE : PHOTO;
  }
  return { tokens };
}
