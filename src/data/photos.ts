/* photos.ts — adding, comparing and deleting progress photos. A photo is a file in your
   private folder (files.ts) and a row that says when and which side (tables.ts). */
import * as Store from "./store";
import { forgetPicture, listFiles, photoPath, removeFiles, upload } from "./files";
import type { Photo, Pose } from "./tables";
import { daysBetween } from "../lib/dates";

export const POSES: { v: Pose; text: string }[] = [{ v: "front", text: "Front" }, { v: "side", text: "Side" }, { v: "back", text: "Back" }];
export const poseName = (p: Pose) => POSES.find((x) => x.v === p)?.text || "Other";
const ORDER: Pose[] = ["front", "side", "back", "other"];
/** The longest side a photo is kept at. Enough to fill a phone, and small enough for years of them. */
export const LONGEST = 1280;

/** A picture you've chosen but not saved yet. It keeps its id, so a retry can't make two. */
export interface Shot { id: string; pose: Pose; blob: Blob; width: number; height: number; url: string }

const adding = new Set<string>();
/** Send one picture: the file first, then its row. Done only when the database has confirmed both. */
export async function addPhoto(shot: Shot, date: string): Promise<void> {
  const path = photoPath(Store.getUserId(), shot.id);
  adding.add(path);
  await upload(path, shot.blob);
  await Store.putMany("photos", [{ id: shot.id, date, pose: shot.pose, path, width: shot.width, height: shot.height, bytes: shot.blob.size, note: "", createdAt: new Date().toISOString() }]);
}
/** Delete a photo for good: the picture itself, then its row. */
export async function deletePhoto(p: Photo): Promise<void> {
  await removeFiles(Store.getUserId(), [p.path]);
  forgetPicture(p.path);
  Store.dropRow("photos", p);
}

/** Newest first, with each day's photos in the same order. */
export function photosByDay(all: Photo[]): { date: string; photos: Photo[] }[] {
  const days = new Map<string, Photo[]>();
  for (const p of all) days.set(p.date, (days.get(p.date) || []).concat(p));
  return Array.from(days, ([date, photos]) => ({ date, photos: photos.sort((a, b) => ORDER.indexOf(a.pose) - ORDER.indexOf(b.pose) || (a.createdAt < b.createdAt ? -1 : 1)) })).sort((a, b) => (a.date < b.date ? 1 : -1));
}
/** One photo a day of that side, oldest first (the last one taken, if there are several). */
export function ofPose(all: Photo[], pose: Pose): Photo[] {
  const by = new Map<string, Photo>();
  for (const p of all.filter((x) => x.pose === pose).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))) by.set(p.date, p);
  return Array.from(by.values()).sort((a, b) => (a.date < b.date ? -1 : 1));
}
/** "6 weeks", "12 days", "3 months" */
export function apart(a: string, b: string): string {
  const d = Math.abs(daysBetween(a, b)), n = d < 14 ? d : d < 100 ? Math.round(d / 7) : Math.round(d / 30.44), what = d < 14 ? "day" : d < 100 ? "week" : "month";
  return n + " " + what + (n === 1 ? "" : "s");
}

/** Match the list to the folder. A picture whose row never got saved is put back in the list
    (under the day it was sent), so nothing private can sit there unseen. Returns the ones whose
    picture is missing. */
export async function matchFolder(): Promise<{ found: number; missing: string[] }> {
  const who = Store.getUserId(), files = await listFiles(who), rows = Store.rows("photos"), known = new Set(rows.map((p) => p.path)), there = new Set(files.map((f) => f.path));
  const lost = files.filter((f) => !known.has(f.path) && !adding.has(f.path));
  if (lost.length && Store.getUserId() === who) {
    await Store.putMany("photos", lost.map((f) => ({ id: /[0-9a-f-]{36}(?=\.jpg$)/.exec(f.path)?.[0] || Store.fresh().id, date: f.at.slice(0, 10), pose: "other" as Pose, path: f.path, width: null, height: null, bytes: f.bytes, note: "", createdAt: f.at })));
  }
  return { found: lost.length, missing: rows.filter((p) => !there.has(p.path)).map((p) => p.path) };
}
