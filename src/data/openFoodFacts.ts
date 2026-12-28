/* openFoodFacts.ts — looks up shop-bought food in Open Food Facts, a free public database
   that anyone can add to (openfoodfacts.org, Open Database Licence). Only the barcode or the
   words you typed are sent. People enter the numbers by hand, so some are missing or wrong:
   anything without calories is left out, and odd numbers are pointed out before you add it. */
import { offRef, type FoodPick } from "../lib/food";

const FIELDS = "code,product_name,product_name_en,brands,quantity,serving_size,serving_quantity,nutriments,product_quantity_unit";
const TIMEOUT_MS = 15000;

type Product = Record<string, unknown> & { nutriments?: Record<string, unknown> };
const plain = (x: unknown) => {
  const t = String(x ?? "").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return t === "null" || t === "undefined" ? "" : t;
};
const amount = (x: unknown, most: number) => { const n = typeof x === "number" ? x : typeof x === "string" && x.trim() ? Number(x) : NaN; return isFinite(n) && n >= 0 && n <= most ? n : null; };
const tenth = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);

/** One of their products → something to log, or null if it has no usable calories. */
export function readProduct(p: Product | null | undefined): FoodPick | null {
  if (!p) return null;
  const n = p.nutriments || {}, kj = amount(n["energy_100g"], 4000);
  const kcal = amount(n["energy-kcal_100g"], 950) ?? (kj == null ? null : kj / 4.184);
  const code = String(p.code ?? "").replace(/\D/g, ""), name = plain(p.product_name_en) || plain(p.product_name);
  if (kcal == null || !name || code.length < 6 || code.length > 14) return null;
  const brands = Array.isArray(p.brands) ? p.brands.map(String) : String(p.brands ?? "").split(",");
  const brand = plain((brands[0] || "").replace(/^[a-z]{2}:/, "")).slice(0, 80);
  const size = plain(p.serving_size).toLowerCase(), pack = (plain(p.quantity) + " " + plain(p.product_quantity_unit)).toLowerCase();
  const unit = /\d\s*(ml|cl|l)\b/.test(size + " " + pack) && !/\d\s*(g|kg)\b/.test(size + " " + pack) ? "ml" : "g";
  const serving = amount(p.serving_quantity, 2000);
  // "2 biscuits (30 g)" → "2 biscuits". Anything that's just a weight becomes "serving".
  const called = plain(p.serving_size).replace(/\(?\s*≈?\s*\d+(?:[.,]\d+)?\s*(g|ml|cl|l|kg|oz|fl oz)\b\.?\s*\)?/gi, "").replace(/[()=]/g, "").replace(/^\s*1\s+(?=[a-z])/i, "").trim().replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  return {
    ref: offRef + code, barcode: code, name: (brand && name.toLowerCase().startsWith(brand.toLowerCase() + " ") ? name.slice(brand.length + 1) : name).slice(0, 150), brand,
    per: 100, unit, kcal: Math.round(kcal), protein: tenth(amount(n["proteins_100g"], 100)), carbs: tenth(amount(n["carbohydrates_100g"], 100)), fat: tenth(amount(n["fat_100g"], 100)),
    serving: serving && serving >= 1 ? { name: (/[a-z]{3}/i.test(called) ? called : "serving").slice(0, 30), amount: tenth(serving)!, about: false } : null,
  };
}

async function get(url: string): Promise<unknown> {
  let res: Response;
  try { res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) }); }
  catch (e) { throw new Error(navigator.onLine === false ? "No signal, so shop-bought food can't be looked up." : (e as Error).name === "TimeoutError" ? "Open Food Facts took too long to answer. Try again." : "Couldn't reach Open Food Facts. Try again in a minute."); }
  if (res.status === 404) return null;
  if (res.status === 429) throw new Error("Open Food Facts is asking us to slow down. Try again in a minute.");
  if (!res.ok) throw new Error("Open Food Facts isn't answering just now. Try again in a minute.");
  return res.json().catch(() => { throw new Error("Open Food Facts sent something the app couldn't read. Try again."); });
}

/** Look one product up by its barcode. null = they don't have it, or it has no calories. */
export async function lookUp(barcode: string): Promise<FoodPick | null> {
  const r = (await get("https://world.openfoodfacts.org/api/v2/product/" + encodeURIComponent(barcode) + "?fields=" + FIELDS)) as { status?: number; product?: Product } | null;
  return r?.product ? readProduct({ ...r.product, code: r.product.code || barcode }) : null;
}

/** Search by name: products sold in the UK first, then anywhere if there are few. */
export async function searchBrands(words: string): Promise<FoodPick[]> {
  const q = words.replace(/[^\p{L}\p{N}\s%']/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!q) return [];
  const ask = async (extra: string) => {
    const r = (await get("https://search.openfoodfacts.org/search?page_size=30&langs=en&fields=" + FIELDS + "&q=" + encodeURIComponent(q + extra))) as { hits?: Product[] } | null;
    return (r?.hits || []).map(readProduct).filter((p): p is FoodPick => p !== null);
  };
  const uk = await ask(' countries:"en:united-kingdom"');
  const all = uk.length >= 5 ? uk : uk.concat(await ask("").catch(() => []));
  const seen = new Set<string>();
  return all.filter((p) => { const k = (p.name + "|" + p.brand + "|" + p.kcal).toLowerCase(); return !seen.has(k) && seen.add(k); }).slice(0, 30);
}
