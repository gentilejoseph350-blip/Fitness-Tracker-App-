/* The barcode scanner: the live camera, a photo of the barcode, or the number typed in. */
import { useEffect, useRef, useState } from "react";
import { barcodeReader } from "../lib/barcode";
import { realBarcode } from "../lib/food";
import { digits } from "../lib/spoken";
import { shrink } from "../lib/image";
import { Sheet } from "./common";
import { NumBox } from "./Mic";

const LOOK_EVERY_MS = 160;
/** A barcode read out loud comes back in bits: "5 000 159", "five oh one". */
const digits0 = (heard: string) => digits(heard.replace(/\b(oh|o)\b/gi, "zero")).replace(/\D/g, "") || null;

export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null), photo = useRef<HTMLInputElement>(null);
  const [say, setSay] = useState("Starting the camera…");
  const [live, setLive] = useState(true);
  const [typed, setTyped] = useState("");
  const found = useRef(onCode); found.current = onCode;

  useEffect(() => {
    let stream: MediaStream | null = null, over = false, timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { over = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't show the camera here.");
        const reader = barcodeReader();
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (over) return stop();
        // Newer iPhones can't focus close up, so zoom in a little and hold it further away.
        const track = stream.getVideoTracks()[0], can = track.getCapabilities?.() as { zoom?: { max: number } } | undefined;
        if (can?.zoom && can.zoom.max >= 2) await track.applyConstraints({ advanced: [{ zoom: 1.8 } as MediaTrackConstraintSet] }).catch(() => {});
        const v = video.current!; v.srcObject = stream; await v.play().catch(() => {});
        const read = await reader, canvas = document.createElement("canvas"), pen = canvas.getContext("2d", { willReadFrequently: true })!;
        if (over) return stop();
        setSay("Hold the barcode in the box, about a hand's length away.");
        const look = async () => {
          if (over) return;
          const w = v.videoWidth, h = v.videoHeight;
          if (w && h) {
            const cw = w * 0.92, ch = h * 0.5, by = Math.min(1, 1100 / cw);
            canvas.width = cw * by; canvas.height = ch * by;
            pen.drawImage(v, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, canvas.width, canvas.height);
            const code = await read(pen.getImageData(0, 0, canvas.width, canvas.height)).catch(() => null);
            if (code && !over) { stop(); found.current(code); return; }
          }
          timer = setTimeout(() => void look(), LOOK_EVERY_MS);
        };
        void look();
      } catch (e) {
        stop(); setLive(false);
        const name = (e as Error).name;
        setSay(name === "NotAllowedError" ? "The app isn't allowed to use the camera. Take a photo of the barcode instead, or type its number." : name === "NotFoundError" || name === "OverconstrainedError" ? "No camera found. Choose a photo of the barcode, or type its number." : (e as Error).message);
      }
    })();
    return stop;
  }, []);

  const fromPhoto = async (f: File | undefined) => {
    if (!f) return;
    setSay("Reading…");
    try {
      const read = await barcodeReader(), code = (await read((await shrink(f, 1600, 0.9)).blob)) || (await read((await shrink(f, 900, 0.9)).blob));
      if (code) onCode(code); else setSay("No barcode found in that photo. Get closer and keep it flat, or type the number.");
    } catch (e) { setSay((e as Error).message); }
  };
  const code = typed.replace(/\D/g, "");
  return (
    <Sheet title="Scan a barcode" onClose={onClose}>
      {live && <div className="camera"><video ref={video} playsInline muted autoPlay aria-label="Camera" /><span aria-hidden="true" /></div>}
      <p className="dim" role="status">{say}</p>
      <button className={"btn wide" + (live ? "" : " primary")} onClick={() => photo.current?.click()}>Use a photo of it</button>
      <input ref={photo} type="file" accept="image/*" hidden data-testid="barcode-photo" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ""; }} />
      <form className="typecode" onSubmit={(e) => { e.preventDefault(); if (realBarcode(code)) onCode(code); else setSay("That number doesn't check out. Look at the digits under the bars again."); }}>
        <NumBox className="field" read={(heard) => digits0(heard)} value={typed} onChange={setTyped} decimal={false} placeholder="Or type the number" ariaLabel="Barcode number" testId="barcode-number" />
        <button className="btn" disabled={code.length < 8}>Look up</button>
      </form>
    </Sheet>
  );
}
