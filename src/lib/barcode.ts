/* barcode.ts — reads a shop barcode from a camera picture. iPhones have nothing built in for
   this, so it uses a small reader (ZXing) that's fetched the first time you scan, from our
   own site, and then kept. The picture never leaves the phone. */
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import { realBarcode } from "./food";

type Read = (picture: ImageData | Blob) => Promise<string | null>;
let ready: Promise<Read> | null = null;

export function barcodeReader(): Promise<Read> {
  return (ready ||= import("zxing-wasm/reader").then(async (z) => {
    await z.prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) }, fireImmediately: true });
    return async (picture: ImageData | Blob) => {
      const found = await z.readBarcodes(picture, { formats: ["EAN13", "EAN8", "UPCA", "UPCE"], tryHarder: true, maxNumberOfSymbols: 1 });
      const code = found[0]?.text.replace(/\D/g, "") || "";
      return realBarcode(code) ? code : null;
    };
  }).catch(() => { ready = null; throw new Error("The barcode reader couldn't load. Check your signal, or type the number."); }));
}
