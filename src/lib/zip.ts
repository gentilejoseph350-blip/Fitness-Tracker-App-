/* zip.ts — just enough of the .zip format to open a MyFitnessPal export and to put your
   photos in one file. Files are read a piece at a time, so a big zip doesn't fill memory. */
export interface ZipEntry { name: string; blob: () => Promise<Blob>; text: () => Promise<string> }

const bytes = async (b: Blob) => new DataView(await b.arrayBuffer());
const BAD = "That zip file couldn't be read. It may be damaged or password-protected.";

export async function readZip(file: Blob): Promise<ZipEntry[]> {
  // The list of contents is at the end, after an optional comment.
  const tailFrom = Math.max(0, file.size - 65557), tail = await bytes(file.slice(tailFrom));
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(BAD);
  const count = tail.getUint16(end + 10, true), size = tail.getUint32(end + 12, true), from = tail.getUint32(end + 16, true);
  if (from === 0xffffffff || from + size > file.size) throw new Error(BAD);
  const list = await bytes(file.slice(from, from + size)), out: ZipEntry[] = [];
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > list.byteLength || list.getUint32(p, true) !== 0x02014b50) throw new Error(BAD);
    const flags = list.getUint16(p + 8, true), how = list.getUint16(p + 10, true), packed = list.getUint32(p + 20, true), nameLen = list.getUint16(p + 28, true), at = list.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, p + 46, nameLen));
    p += 46 + nameLen + list.getUint16(p + 30, true) + list.getUint16(p + 32, true);
    if (name.endsWith("/")) continue;
    const blob = async () => {
      if (flags & 1 || (how !== 0 && how !== 8)) throw new Error(BAD);
      const head = await bytes(file.slice(at, at + 30));
      if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new Error(BAD);
      const start = at + 30 + head.getUint16(26, true) + head.getUint16(28, true), raw = file.slice(start, start + packed);
      if (how === 0) return raw;
      try { return await new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob(); } catch { throw new Error(BAD); }
    };
    out.push({ name, blob, text: async () => (await blob()).text() });
  }
  return out;
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(b: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** Put files in one zip, as they are: photos don't get smaller by squeezing them again. */
export async function writeZip(files: { name: string; data: Blob }[], when = new Date()): Promise<Blob> {
  const parts: BlobPart[] = [], list: BlobPart[] = [];
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1), date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  let at = 0, listSize = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), crc = crc32(new Uint8Array(await f.data.arrayBuffer()));
    const both = (v: DataView, o: number) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, 0, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, f.data.size, true); v.setUint32(o + 18, f.data.size, true); v.setUint16(o + 22, name.length, true); };
    const head = new DataView(new ArrayBuffer(30)); head.setUint32(0, 0x04034b50, true); both(head, 4);
    const row = new DataView(new ArrayBuffer(46)); row.setUint32(0, 0x02014b50, true); row.setUint16(4, 20, true); both(row, 6); row.setUint32(42, at, true);
    parts.push(head.buffer as ArrayBuffer, name, f.data); list.push(row.buffer as ArrayBuffer, name);
    at += 30 + name.length + f.data.size; listSize += 46 + name.length;
  }
  if (at > 0xfffffff0 || files.length > 65000) throw new Error("That's too much for one file.");
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, listSize, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...list, end.buffer as ArrayBuffer], { type: "application/zip" });
}
