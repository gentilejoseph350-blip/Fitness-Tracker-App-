/* Share: makes a picture of a session, a personal best, a week or a month, and hands it to the
   phone's share sheet. What's allowed on it is in data/share.ts, how it's drawn in lib/poster.ts. */
import { useEffect, useRef, useState } from "react";
import * as Store from "../data/store";
import { deliverFile } from "../data/exportImport";
import { picture } from "../data/files";
import { poseName } from "../data/photos";
import { KINDS, optionsFor, posterFor, readShare, type ShareKind } from "../data/share";
import { Choice, goBack, ICONS, Sheet, toast } from "../components/common";
import { TextBox } from "../components/Mic";
import { useGarmin } from "../components/Watch";
import { shortDate } from "../lib/dates";
import { openImage, shrink } from "../lib/image";
import { drawPoster, fontsReady, SIZES, type Look, type Shape } from "../lib/poster";
import { Pic } from "./Photos";

const NONE: Record<ShareKind, string> = {
  session: "Finish a session and you can share it from here.", week: "Finish a session and your week shows up here.", month: "Finish a session and your month shows up here.",
  best: "No personal bests yet. Beat your best set on a lift and it shows up here.",
};
interface Pictured { of: string; file: File; url: string; says: string }

export function ShareView({ arg }: { arg: string }) {
  useGarmin();
  const [{ kind, id }, setWhich] = useState<{ kind: ShareKind; id: string }>(() => readShare(arg));
  const [shape, setShape] = useState<Shape>("story"), [picked, setLook] = useState<Look | null>(null), [photo, setPhoto] = useState<HTMLImageElement | null>(null), [at, setAt] = useState(50);
  const [added, setAdded] = useState<string[]>([]), [words, setWords] = useState("");   // both start empty for every picture
  const [shows, setShows] = useState<"map" | "list" | null>(null);   // until you say, a photo gets the muscle map
  const [choosing, setChoosing] = useState(() => readShare(arg).photo), [pic, setPic] = useState<Pictured | null>(null), [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement | null>(null);

  const options = optionsFor(kind, id), here = id || options[0]?.id || "", made = here ? posterFor(kind, here) : null, look = picked || (kind === "best" ? "yellow" : "dark");
  const canMap = !!made?.poster.map, map = canMap && (shows ? shows === "map" : look === "photo");
  const extras = made?.extras.filter((x) => added.includes(x.id)) || [], size = SIZES[shape], loose = photo && look === "photo" ? Math.abs(photo.width / photo.height - size.w / size.h) > 0.02 : false;
  /** Everything that's on the picture. Until the picture catches up with it, it can't be shared. */
  const wanted = made ? JSON.stringify([made, shape, look, look === "photo" && photo?.src, at, extras, words, map]) : "";
  useEffect(() => {
    if (!made) return setPic(null);
    let on = true;
    const t = setTimeout(async () => {
      try {
        await fontsReady("FAT2FIT 0123456789");
        if (!on) return;
        const says = drawPoster((canvas.current ||= document.createElement("canvas")), made.poster, { shape, look, words, extras, photo, at: at / 100, map });
        const type = look === "photo" ? "image/jpeg" : "image/png", blob = await new Promise<Blob | null>((done) => canvas.current!.toBlob(done, type, 0.92));
        if (!on) return;
        if (!blob) throw new Error();
        setPic({ of: wanted, file: new File([blob], made.file + (look === "photo" ? ".jpg" : ".png"), { type }), url: URL.createObjectURL(blob), says }); setError("");
      } catch { if (on) setError("The picture couldn't be made. Close the app, open it again and retry."); }
    }, 90);
    return () => { on = false; clearTimeout(t); };
  }, [wanted]);
  useEffect(() => () => { if (pic) URL.revokeObjectURL(pic.url); }, [pic]);

  const other = (k: ShareKind, i: string) => { setWhich({ kind: k, id: i }); setAdded([]); setWords(""); if (k !== kind && picked !== "photo") setLook(null); };
  const share = async () => {
    const how = await deliverFile(pic!.file, true);
    setError(how === "refused" ? "Your phone didn't open its share sheet. Hold your finger on the picture to save it instead." : "");
    if (how === "downloaded") toast("Picture saved");
  };
  const usePhoto = (img: HTMLImageElement) => { setPhoto(img); setAt(50); setLook("photo"); setChoosing(false); };
  const ready = !!pic && pic.of === wanted;
  return (
    <div className="view sharing">
      <header className="top"><button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button><h1>Share</h1></header>
      <Choice label="What to share" value={kind} options={KINDS} onChange={(k) => other(k, "")} />
      {!made ? <p>{kind === "best" && Store.isPartial() ? "Personal bests need your whole history, so they show up once there's signal." : NONE[kind]}</p> : <>
        <select className="field" aria-label="Which one" data-testid="share-which" value={here} onChange={(e) => other(kind, e.target.value)}>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        {error && <p className="outcome bad" role="alert">{error}</p>}
        <div className="posterbox">{pic && <img className={"poster" + (ready ? "" : " old")} src={pic.url} alt={pic.says} width={size.w} height={size.h} data-testid="poster" />}</div>
        <Choice label="Background" value={look} options={[{ v: "dark", text: "Dark" }, { v: "yellow", text: "Yellow" }, { v: "photo", text: "My photo" }]} onChange={(v) => { if (v === "photo") setChoosing(true); else setLook(v); }} />
        {canMap && <Choice label="What it shows" value={map ? "map" : "list"} options={[{ v: "list", text: kind === "week" ? "Days" : kind === "month" ? "Calendar" : "Exercises" }, { v: "map", text: "Muscle map" }]} onChange={setShows} />}
        <Choice label="Shape" value={shape} options={[{ v: "story", text: "Story" }, { v: "post", text: "Post" }]} onChange={setShape} />
        {loose && <label className="inline slide"><span>Move the photo</span><input type="range" min={0} max={100} value={at} data-testid="photo-at" onChange={(e) => setAt(Number(e.target.value))} /></label>}
        <section>
          <h2>Add to it</h2>
          {made.extras.length > 0 && <><p className="dim">These are private, so they're only on this picture if you turn them on.</p>
            <div className="adds">{made.extras.map((x) => <button key={x.id} aria-pressed={added.includes(x.id)} data-testid={"add-" + x.id} onClick={() => setAdded(added.includes(x.id) ? added.filter((y) => y !== x.id) : [...added, x.id])}><b>{x.name}</b><span>{x.value}</span></button>)}</div></>}
          <TextBox value={words} maxLength={120} placeholder="Your own words" label="Your own words" testId="share-words" onChange={setWords} />
        </section>
        <details className="old"><summary>Putting it on Strava</summary><p>Strava takes pictures from your photos. Hold your finger on the picture above and save it. Then in Strava, open the activity, tap the three dots, Edit Activity, Add Photos.</p></details>
      </>}
      {made && <div className="finish"><button className="btn primary big wide" data-testid="share" disabled={!ready} onClick={() => void share()}>Share</button></div>}
      {choosing && made && <PhotoSheet onPick={usePhoto} onClose={() => setChoosing(false)} />}
    </div>
  );
}

function PhotoSheet({ onPick, onClose }: { onPick: (img: HTMLImageElement) => void; onClose: () => void }) {
  const file = useRef<HTMLInputElement>(null), [say, setSay] = useState(""), mine = Store.needsStage2() ? [] : Store.rows("photos").sort((a, b) => (a.date + a.createdAt < b.date + b.createdAt ? 1 : -1)).slice(0, 12);
  const open = async (get: () => Promise<HTMLImageElement>) => { setSay("Opening…"); try { onPick(await get()); } catch (e) { setSay((e as Error).message); } };
  return (
    <Sheet title="Add a photo" onClose={onClose}>
      <button className="btn primary wide withicon center" onClick={() => file.current?.click()}>{ICONS.camera()}Take or choose a photo</button>
      <input ref={file} type="file" accept="image/*" hidden data-testid="share-photo" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void open(async () => openImage((await shrink(f, 1920, 0.9)).blob)); }} />
      {say && <p className="outcome" role="status">{say}</p>}
      {mine.length > 0 && <><h3>Or one of your progress photos</h3>
        <div className="pics">{mine.map((p) => <button key={p.id} data-testid="share-progress-photo" aria-label={"Use " + poseName(p.pose).toLowerCase() + ", " + shortDate(p.date)} onClick={() => void open(async () => openImage(await (await fetch(await picture(p.path))).blob()))}><Pic path={p.path} alt="" /><span>{poseName(p.pose)}, {shortDate(p.date)}</span></button>)}</div></>}
      <p className="dim">It only goes on this picture. The app doesn't keep a copy.</p>
    </Sheet>
  );
}
