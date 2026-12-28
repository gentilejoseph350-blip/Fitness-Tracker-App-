/* files.ts — your progress photos' private folder in Supabase. Each file is at
   <your user id>/<photo id>.jpg, and the database only lets you touch your own folder.
   There are no public links: pictures are fetched with your login, held in memory while the
   app is open, and never written to the phone. */
import { friendlyError, isNoConnection, needLogin, supabase } from "../lib/supabase";

const folder = () => supabase.storage.from("progress-photos");
export const photoPath = (userId: string, id: string) => userId + "/" + id + ".jpg";

function problem(e: { message: string }): Error {
  if (isNoConnection(e)) return new Error("Photos need signal, and there isn't any right now.");
  if (/bucket not found/i.test(e.message)) return new Error("The private photo folder isn't there yet. Run the database update again (see the Today screen), or look at Photos in the README.");
  if (/exceeded|quota|payload too large|maximum allowed size/i.test(e.message)) return new Error("There's no room for that photo. The free plan holds 1 GB.");
  return new Error(friendlyError(e));
}
/** Put a picture in the folder. Sending the same one again is harmless. */
export async function upload(path: string, blob: Blob): Promise<void> {
  try {
    await needLogin();
    const jpeg = blob.type === "image/jpeg" ? blob : new Blob([blob], { type: "image/jpeg" });   // the folder takes nothing else
    const { error } = await folder().upload(path, jpeg, { contentType: "image/jpeg", cacheControl: "0", upsert: true });
    if (error) throw error;
  } catch (e) { throw problem(e as Error); }
}
export async function download(path: string): Promise<Blob> {
  const { data, error } = await folder().download(path, {}, { cache: "no-store" });
  if (error) throw problem(error);
  return data;
}
/** What's really in your folder: each file's name and when it went in. */
export async function listFiles(userId: string): Promise<{ path: string; at: string; bytes: number | null }[]> {
  const out: { path: string; at: string; bytes: number | null }[] = [], PAGE = 500;
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await folder().list(userId, { limit: PAGE, offset });
    if (error) throw problem(error);
    for (const f of data) if (f.id && f.name.endsWith(".jpg")) out.push({ path: userId + "/" + f.name, at: f.created_at || new Date().toISOString(), bytes: Number(f.metadata?.size) || null });
    if (data.length < PAGE) return out;
  }
}
/** Delete files for good, and make sure they've gone. */
export async function removeFiles(userId: string, paths: string[]): Promise<void> {
  try {
    await needLogin();
    for (let i = 0; i < paths.length; i += 100) {
      const { data, error } = await folder().remove(paths.slice(i, i + 100));
      if (error) throw error;
      if (data.length < Math.min(100, paths.length - i)) {   // some weren't there, or wouldn't go: look
        const left = new Set((await listFiles(userId)).map((f) => f.path));
        if (paths.slice(i, i + 100).some((p) => left.has(p))) throw new Error("Supabase didn't delete the picture. Try again.");
      }
    }
  } catch (e) { throw problem(e as Error); }
}

// ---------------- pictures on screen ----------------
const shown = new Map<string, Promise<string>>();
/** The picture as something an <img> can show. Fetched once, then kept in memory. */
export function picture(path: string): Promise<string> {
  let p = shown.get(path);
  if (!p) { p = download(path).then((b) => URL.createObjectURL(b)); shown.set(path, p); p.catch(() => shown.delete(path)); }
  return p;
}
export function forgetPicture(path: string) { const p = shown.get(path); shown.delete(path); void p?.then((u) => URL.revokeObjectURL(u), () => {}); }
export function forgetPictures() { Array.from(shown.keys()).forEach(forgetPicture); }
