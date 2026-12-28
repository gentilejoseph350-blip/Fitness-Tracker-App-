/* tables.ts — the simple tables, where one row is one thing you added and it has its own id.

   Each says how a database row turns into an item and back. Everything else about them
   (saving, waiting for signal, the phone's copy) is shared, in store.ts. To add a table:
   the SQL, a line in RowTypes, an entry in ROWS, and the lists in exportImport.ts. */
import type { Row } from "./db";
import { dayDate } from "../lib/dates";

export type Meal = "breakfast" | "lunch" | "dinner" | "snacks" | "drinks";
export const MEALS: { id: Meal; name: string }[] = [
  { id: "breakfast", name: "Breakfast" }, { id: "lunch", name: "Lunch" }, { id: "dinner", name: "Dinner" }, { id: "snacks", name: "Snacks" }, { id: "drinks", name: "Drinks" },
];
export const mealName = (m: string) => MEALS.find((x) => x.id === m)?.name || "Snacks";

/** Calories, and grams of the rest. null = nobody knows, which is not the same as none. */
export interface Nutrition { kcal: number; protein: number | null; carbs: number | null; fat: number | null }
export interface FoodEntry extends Nutrition {
  id: string; date: string; meal: Meal; name: string; brand: string; amount: number | null; unit: string;
  estimated: boolean; source: string; ref: string; note: string; createdAt: string;
}
/** A food you've saved, scanned or typed in. The numbers are for `per` of `unit`. */
export interface Food extends Nutrition {
  id: string; name: string; brand: string; barcode: string | null; ref: string; per: number; unit: "g" | "ml" | "serving";
  servingName: string; servingAmount: number | null; createdAt: string;
}
export type MealItem = Pick<FoodEntry, "name" | "brand" | "amount" | "unit" | "kcal" | "protein" | "carbs" | "fat" | "estimated" | "ref">;
export interface SavedMeal { id: string; name: string; items: MealItem[]; createdAt: string }
export type Pose = "front" | "side" | "back" | "other";
export interface Photo { id: string; date: string; pose: Pose; path: string; width: number | null; height: number | null; bytes: number | null; note: string; createdAt: string }
export interface GarminDay { id: string; date: string; data: Record<string, unknown>; createdAt: string }
/** linkBy "me" = you chose (or removed) the session it belongs to. Otherwise the app works it out. */
export interface GarminActivity { id: string; garminId: string; date: string; data: Record<string, unknown>; workoutId: string | null; linkBy: "" | "me"; createdAt: string }

export interface RowTypes { food: FoodEntry; foods: Food; meals: SavedMeal; photos: Photo; days: GarminDay; activities: GarminActivity }
export type RowKind = keyof RowTypes;
export type Rows = { [K in RowKind]: Map<string, RowTypes[K]> };

const text = (x: unknown) => String(x ?? "");
const num = (x: unknown) => (x == null ? null : Number(x));
const nutrition = (r: Row): Nutrition => ({ kcal: Number(r.kcal), protein: num(r.protein_g), carbs: num(r.carbs_g), fat: num(r.fat_g) });
const grams = (x: Nutrition) => ({ kcal: x.kcal, protein_g: x.protein, carbs_g: x.carbs, fat_g: x.fat });

interface Def<T> { table: string; order: string; label: (x: T) => string; read: (r: Row) => Omit<T, "id" | "createdAt">; write: (x: T) => Row; day?: (x: T) => string }
export const ROWS: { [K in RowKind]: Def<RowTypes[K]> } = {
  food: {
    table: "food_entries", order: "eaten_on", day: (x) => x.date, label: (x) => x.name + ", " + mealName(x.meal).toLowerCase() + " " + dayDate(x.date),
    read: (r) => ({ date: text(r.eaten_on), meal: MEALS.some((m) => m.id === r.meal) ? (r.meal as Meal) : "snacks", name: text(r.name), brand: text(r.brand), amount: num(r.amount), unit: text(r.unit), ...nutrition(r), estimated: !!r.estimated, source: text(r.source), ref: text(r.ref), note: text(r.note) }),
    write: (x) => ({ eaten_on: x.date, meal: x.meal, name: x.name, brand: x.brand, amount: x.amount, unit: x.unit, ...grams(x), estimated: x.estimated, source: x.source, ref: x.ref, note: x.note }),
  },
  foods: {
    table: "foods", order: "created_at", label: (x) => "Your food: " + x.name,
    read: (r) => ({ name: text(r.name), brand: text(r.brand), barcode: r.barcode ? text(r.barcode) : null, ref: text(r.ref), per: Number(r.per_amount) || 100, unit: r.per_unit === "ml" || r.per_unit === "serving" ? r.per_unit : "g", ...nutrition(r), servingName: text(r.serving_name), servingAmount: num(r.serving_amount) }),
    write: (x) => ({ name: x.name, brand: x.brand, barcode: x.barcode, ref: x.ref, per_amount: x.per, per_unit: x.unit, ...grams(x), serving_name: x.servingName, serving_amount: x.servingAmount }),
  },
  meals: {
    table: "saved_meals", order: "created_at", label: (x) => "Saved meal: " + x.name,
    read: (r) => ({ name: text(r.name), items: Array.isArray(r.items) ? (r.items as MealItem[]) : [] }),
    write: (x) => ({ name: x.name, items: x.items }),
  },
  photos: {
    table: "progress_photos", order: "taken_on", day: (x) => x.date, label: (x) => "Photo, " + dayDate(x.date),
    read: (r) => ({ date: text(r.taken_on), pose: (["front", "side", "back"].includes(text(r.pose)) ? r.pose : "other") as Pose, path: text(r.path), width: num(r.width), height: num(r.height), bytes: num(r.bytes), note: text(r.note) }),
    write: (x) => ({ taken_on: x.date, pose: x.pose, path: x.path, width: x.width, height: x.height, bytes: x.bytes, note: x.note }),
  },
  days: {
    table: "garmin_days", order: "day", day: (x) => x.date, label: (x) => "Garmin, " + dayDate(x.date),
    read: (r) => ({ date: text(r.day), data: (r.data || {}) as Record<string, unknown> }),
    write: (x) => ({ day: x.date, data: x.data }),
  },
  activities: {
    table: "garmin_activities", order: "day", day: (x) => x.date, label: (x) => "Garmin activity, " + dayDate(x.date),
    read: (r) => ({ garminId: text(r.garmin_id), date: text(r.day), data: (r.data || {}) as Record<string, unknown>, workoutId: r.workout_id ? text(r.workout_id) : null, linkBy: r.link_by === "me" ? "me" : "" }),
    write: (x) => ({ garmin_id: x.garminId, day: x.date, data: x.data, workout_id: x.workoutId, link_by: x.linkBy }),
  },
};
export const ROW_KINDS = Object.keys(ROWS) as RowKind[];
export const noRows = (): Rows => ({ food: new Map(), foods: new Map(), meals: new Map(), photos: new Map(), days: new Map(), activities: new Map() });

export function toItem<K extends RowKind>(kind: K, r: Row): RowTypes[K] {
  return { ...ROWS[kind].read(r), id: text(r.id), createdAt: text(r.created_at) } as unknown as RowTypes[K];
}
export function toRow<K extends RowKind>(kind: K, x: RowTypes[K], userId: string): Row {
  return { id: x.id, user_id: userId, ...ROWS[kind].write(x), created_at: x.createdAt };
}
