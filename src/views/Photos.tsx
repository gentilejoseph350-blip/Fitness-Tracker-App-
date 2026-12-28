/* Progress photos: add them, put two days side by side, delete them. Only you can see them. */
import { useEffect, useRef, useState } from "react";
import * as Store from "../data/store";
import { read } from "../data/coachApi";
import { download, picture } from "../data/files";
import { addPhoto, apart, deletePhoto, LONGEST, matchFolder, ofPose, photosByDay, poseName, POSES, type Shot } from "../data/photos";
import type { Photo, Pose } from "../data/tables";
import { Choice, ICONS, Sheet, toast, useStore } from "../components/common";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { dayDate, longDate, shortDate, todayDate } from "../lib/dates";
import { shrink } from "../lib/image";

const withYear = (d: string) => (d.slice(0, 4) === todayDate().slice(0, 4) ? shortDate(d) : shortDate(d) + " " + d.slice(0, 4));

export function PhotosView() {
  useStore();
  const all = Store.rows("photos"), days = photosByDay(all), off = Store.needsStage2();
  const [adding, setAdding] = useState(false), [open, setOpen] = useState<string | null>(null), [say, setSay] = useState("");
  useEffect(() => {
    if (off) return;
    matchFolder().then((r) => { if (r.found) toast(r.found === 1 ? "Found a photo that wasn't listed" : "Found " + r.found + " photos that weren't listed"); }, (e) => setSay((e as Error).message));
  }, [off]);
  const photo = open ? all.find((p) => p.id === open) : undefined;
  return (
    <div className="view">
      <header className="top"><a className="iconbtn" href="#/progress" aria-label="Back to Progress">{ICONS.back()}</a><h1>Photos</h1></header>
      {off ? <UpdateNeeded /> : <>
        {say && <p className="outcome" role="alert">{say}</p>}
        <button className="btn primary big wide withicon center" data-testid="add-photos" onClick={() => setAdding(true)}>{ICONS.camera()}Add photos</button>
        {!days.length && <p>Only you can see these. They go in a private folder in your own database that opens with your login, and you can delete them for good at any time.</p>}
        <Compare all={all} />
        {days.map((d) => (
          <section key={d.date}><h2>{longDate(d.date)}{d.date.slice(0, 4) !== todayDate().slice(0, 4) && " " + d.date.slice(0, 4)}</h2>
            <div className="pics">{d.photos.map((p) => <button key={p.id} data-testid="photo" aria-label={"Open " + poseName(p.pose).toLowerCase() + ", " + dayDate(p.date)} onClick={() => setOpen(p.id)}><Pic path={p.path} alt="" /><span>{poseName(p.pose)}</span></button>)}</div></section>
        ))}
        {days.length > 0 && <p className="dim">Only you can see these. They're in a private folder in your own database, not on this phone.</p>}
      </>}
      {adding && <AddSheet onClose={() => setAdding(false)} />}
      {photo && <OneSheet photo={photo} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** A picture from the private folder. It's fetched when it's about to come on screen. */
export function Pic({ path, alt, whole }: { path: string; alt: string; whole?: boolean }) {
  const box = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), [url, setUrl] = useState(""), [bad, setBad] = useState(false), [go, setGo] = useState(0);
  useEffect(() => {
    const w = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setNear(true); w.disconnect(); } }, { rootMargin: "400px" });
    w.observe(box.current!);
    return () => w.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let on = true;
    setUrl(""); setBad(false);
    picture(path).then((u) => { if (on) setUrl(u); }, () => { if (on) setBad(true); });
    return () => { on = false; };
  }, [near, path, go]);
  return <div ref={box} className={"pic" + (whole ? " whole" : "")}>{url ? <img src={url} alt={alt} decoding="async" /> : bad ? <span role="button" className="dim" onClick={(e) => { e.stopPropagation(); e.preventDefault(); setGo(go + 1); }}>Couldn't load. Tap to try again</span> : null}</div>;
}

function Compare({ all }: { all: Photo[] }) {
  const poses = POSES.filter((p) => ofPose(all, p.v).length > 1), [want, setWant] = useState<Pose>("front"), [picked, setPicked] = useState<[string, string]>(["", ""]);
  const [busy, setBusy] = useState(false), [said, setSaid] = useState<{ bad?: boolean; text: string } | null>(null);
  if (!poses.length) return all.length ? <p className="dim">Take the same view on another day and you can put the two next to each other here.</p> : null;
  const pose = poses.some((p) => p.v === want) ? want : poses[0].v, list = ofPose(all, pose);
  const a = list.find((p) => p.id === picked[0]) || list[0], b = list.find((p) => p.id === picked[1]) || list[list.length - 1], two = [a, b];
  const pick = (i: 0 | 1, id: string) => { setPicked(i ? [a.id, id] : [id, b.id]); setSaid(null); };
  const ask = async () => {
    const [old, now] = a.date <= b.date ? [a, b] : [b, a];
    setBusy(true); setSaid(null);
    try {
      const r = await read("photos", await Promise.all([download(old.path), download(now.path)]), poseName(pose).toLowerCase() + " view, " + longDate(old.date) + " " + old.date.slice(0, 4) + ", then " + longDate(now.date) + " " + now.date.slice(0, 4) + ", " + apart(old.date, now.date) + " later");
      setSaid({ text: r.text });
    } catch (e) { setSaid({ bad: true, text: (e as Error).message }); } finally { setBusy(false); }
  };
  return (
    <section data-testid="compare"><h2>Side by side</h2>
      {poses.length > 1 && <Choice label="Which view" value={pose} options={poses} onChange={(v) => { setWant(v); setPicked(["", ""]); setSaid(null); }} />}
      <div className="sidebyside">{two.map((p, i) => (
        <div key={i}><Pic path={p.path} alt={poseName(pose) + ", " + withYear(p.date)} />
          <select className="field" aria-label={i ? "Second photo" : "First photo"} data-testid={"compare-" + i} value={p.id} onChange={(e) => pick(i as 0 | 1, e.target.value)}>{list.map((x) => <option key={x.id} value={x.id}>{withYear(x.date)}</option>)}</select></div>
      ))}</div>
      {a.id !== b.id && <>
        <p>{apart(a.date, b.date)} apart.</p>
        {said && <p className={"outcome" + (said.bad ? " bad" : "")} role="status" data-testid="photo-comment">{said.text}</p>}
        <button className="btn wide" disabled={busy} data-testid="photo-comment-ask" onClick={() => void ask()}>{busy ? "Looking…" : "Ask the coach about these two"}</button>
        <p className="dim">That sends these two photos to Claude, just this once. The app doesn't keep the answer.</p></>}
    </section>
  );
}

function AddSheet({ onClose }: { onClose: () => void }) {
  const today = todayDate(), [date, setDate] = useState(today), [shots, setShots] = useState<Shot[]>([]), [busy, setBusy] = useState(""), [say, setSay] = useState("");
  const file = useRef<HTMLInputElement>(null), target = useRef<Pose>("front"), live = useRef(shots);
  live.current = shots;
  useEffect(() => () => live.current.forEach((s) => URL.revokeObjectURL(s.url)), []);
  const choose = async (f: File | undefined) => {
    if (!f) return;
    const pose = target.current;
    setSay("");
    try {
      const small = await shrink(f, LONGEST), old = live.current.find((s) => s.pose === pose);
      if (old) URL.revokeObjectURL(old.url);
      setShots(live.current.filter((s) => s.pose !== pose).concat({ ...small, id: crypto.randomUUID(), pose, url: URL.createObjectURL(small.blob) }));
    } catch (e) { setSay((e as Error).message); }
  };
  const save = async () => {
    const n = shots.length;
    setSay("");
    for (const [i, s] of shots.entries()) {
      setBusy("Saving " + (n > 1 ? i + 1 + " of " + n : "") + "…");
      try { await addPhoto(s, date); } catch (e) { setBusy(""); setSay((e as Error).message + (i ? " The first " + (i === 1 ? "one is" : i + " are") + " saved." : " Nothing has been saved yet.") + " Your " + (n - i === 1 ? "photo is" : "photos are") + " still here, so you can try again."); return; }
      URL.revokeObjectURL(s.url);
      setShots((all) => all.filter((x) => x.id !== s.id));
    }
    toast(n === 1 ? "Photo saved" : n + " photos saved");
    onClose();
  };
  const mayClose = () => !busy && (!shots.length || confirm("Close without saving " + (shots.length === 1 ? "this photo" : "these " + shots.length + " photos") + "? A photo you've just taken isn't kept anywhere else."));
  return (
    <Sheet title="Add photos" onClose={onClose} mayClose={mayClose}>
      <input ref={file} type="file" accept="image/*" hidden data-testid="photo-file" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
      <p>Use the same spot, light and time of day each time. Stand back so all of you fits.</p>
      <div className="pics">{POSES.map((p) => {
        const s = shots.find((x) => x.pose === p.v);
        return <button key={p.v} className={s ? "" : "empty"} disabled={!!busy} data-testid={"shoot-" + p.v} onClick={() => { target.current = p.v; file.current?.click(); }}><div className="pic">{s ? <img src={s.url} alt={"Your " + p.text.toLowerCase() + " photo"} /> : ICONS.camera()}</div><span>{p.text}</span></button>;
      })}</div>
      <label className="inline"><span>Taken on</span><input type="date" className="field date" value={date} max={today} disabled={!!busy} data-testid="photo-date" onChange={(e) => setDate(e.target.value || today)} /></label>
      {say && <p className="outcome bad" role="alert">{say}</p>}
      <button className="btn primary big wide" data-testid="photos-save" disabled={!shots.length || !!busy} onClick={() => void save()}>{busy || (say && shots.length ? "Try again" : shots.length ? "Save " + (shots.length === 1 ? "photo" : shots.length + " photos") : "Choose at least one")}</button>
      <p className="dim">They go straight to your private folder. Keep this open until they're saved.</p>
    </Sheet>
  );
}

function OneSheet({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [say, setSay] = useState(""), name = poseName(photo.pose);
  const change = (p: Partial<Photo>) => Store.putRow("photos", { ...photo, ...p });
  const remove = async () => {
    if (!confirm("Delete this photo from " + dayDate(photo.date) + " (" + name.toLowerCase() + ")? The picture goes for good.")) return;
    setBusy(true); setSay("");
    try { await deletePhoto(photo); toast("Photo deleted"); onClose(); } catch (e) { setSay((e as Error).message); setBusy(false); }
  };
  return (
    <Sheet title={name + ", " + withYear(photo.date)} onClose={onClose}>
      <Pic path={photo.path} alt={name + ", " + dayDate(photo.date)} whole />
      <Choice label="Which view" value={photo.pose} options={[...POSES, { v: "other" as Pose, text: "Other" }]} onChange={(pose) => change({ pose })} />
      <label className="inline"><span>Taken on</span><input type="date" className="field date" value={photo.date} max={todayDate()} onChange={(e) => { if (e.target.value) change({ date: e.target.value }); }} /></label>
      {say && <p className="outcome bad" role="alert">{say}</p>}
      <button className="btn danger wide" disabled={busy} data-testid="photo-delete" onClick={() => void remove()}>{busy ? "Deleting…" : "Delete this photo"}</button>
    </Sheet>
  );
}
