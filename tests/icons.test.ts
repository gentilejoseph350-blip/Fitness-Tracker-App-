/* The app's icon: every file the page and the manifest name is there, at the size they say. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("index.html", "utf8"), manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")) as { name: string; short_name: string; icons: { src: string; sizes: string; purpose: string }[] };
/** A PNG says how big it is in its first 24 bytes. */
const sizeOf = (file: string) => { const b = readFileSync("public/" + file); expect(b.toString("latin1", 1, 4)).toBe("PNG"); return b.readUInt32BE(16) + "x" + b.readUInt32BE(20); };

describe("the app icon", () => {
  const linked = [...page.matchAll(/<link rel="(apple-touch-icon|icon)"[^>]*href="\/([^"]+)"/g)].map((m) => ({ rel: m[1], file: m[2], sizes: /sizes="([^"]+)"/.exec(m[0])?.[1] }));
  it("is there in every size the phone asks for", () => {
    for (const x of [...linked.filter((l) => l.file.endsWith(".png")), ...manifest.icons.map((i) => ({ file: i.src, sizes: i.sizes }))]) expect([x.file, sizeOf(x.file)]).toEqual([x.file, x.sizes]);
    expect(linked.find((l) => l.rel === "apple-touch-icon")?.sizes).toBe("180x180");
    expect(manifest.icons.map((i) => i.sizes + " " + i.purpose)).toEqual(["192x192 any", "512x512 any", "192x192 maskable", "512x512 maskable"]);
  });
  it("has a name the old one never used, and leaves no old ones behind", () => {
    const used = [...linked.map((l) => l.file), ...manifest.icons.map((i) => i.src)].map((f) => f.replace("icons/", ""));
    expect(readdirSync("public/icons").sort()).toEqual([...new Set(used)].sort());
    for (const f of used) expect(f).toMatch(/^fat2fit/);
    expect([manifest.name, manifest.short_name]).toEqual(["FAT2FIT", "FAT2FIT"]);
  });
});
