import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as Store from "../data/store";
import * as Api from "../data/coachApi";
import { latestReview, reviewFor } from "../data/review";
import { ICONS, toast, useStore } from "../components/common";
import { actionProblem, carryOut, describeAction, takeBack, turnDown, type ChatAction } from "../coach/actions";
import { useAttach } from "../components/Attach";
import { SuggestionsSheet } from "../components/CoachCards";
import { useMic } from "../components/Mic";
import { useNewest } from "../components/newest";
import { suggestedNow } from "../data/suggest";
import { canSpeak, hush, say, wakeVoice } from "../coach/voice";
import { todayDate } from "../lib/dates";
import { splitNote } from "../lib/files";

const IDEAS = ["Bench 80 for 3 sets of 8, last set was a grind", "I had a chicken wrap and a flat white", "Back squats are hurting my knee", "I've only got 30 minutes today", "Build me a new plan from scratch"];
/** One tap under the conversation. The ones ending in … fill the box for you to finish. */
const QUICK: { name: string; text: string; finish?: boolean }[] = [
  { name: "What should I do today?", text: "What should I do today?" },
  { name: "I had…", text: "I had ", finish: true },
  { name: "I've only got…", text: "I've only got 30 minutes today", finish: true },
  { name: "What should I eat?", text: "What should I eat with what's left today?" },
  { name: "How's my week?", text: "How's my week going?" },
  { name: "I slept badly", text: "I slept badly. Should I go lighter today?" },
];
const PAGE = 30;
/** From the weekly check-in: starts you off with what you wrote. */
function sorePoint() { const s = Store.needsStage1() ? undefined : reviewFor(latestReview()).sore[0]; return s ? "About " + s.name + ": " + s.text.replace(/^You/, "I") + ". What can I do instead for now?" : ""; }

export function CoachView({ start }: { start: string }) {
  useStore();
  useSyncExternalStore(Api.subscribe, Api.getTick);
  const [text, setText] = useState(() => (start === "plan" ? "Help me build a new plan. " : start === "pain" ? sorePoint() : start.startsWith("say:") ? start.slice(4) : "")), [shown, setShown] = useState(PAGE);
  const box = useRef<HTMLTextAreaElement>(null), attach = useAttach(), mic = useMic(setText, () => { box.current?.focus(); toast("Now tap the mic on your keyboard."); });
  const blocked = Store.needsUpdate(), [advice, setAdvice] = useState(false);
  useEffect(() => { if (!blocked) void Api.checkStatus(); }, [blocked]);
  useEffect(() => hush, []);   // leaving the screen stops it reading out
  const status = Api.getStatus(), messages = Store.chatMessages(), sending = Api.isSending(), problem = Api.getProblem(), last = messages[messages.length - 1];
  const off = blocked || status.state === "off", newest = useNewest(last?.id, last?.role === "user", !off);

  // Read out a reply that arrives while you're here, not the ones that were already on screen.
  const heard = useRef(last?.id);
  useEffect(() => {
    if (!last || last.id === heard.current) return;
    heard.current = last.id;
    if (last.role === "assistant" && Store.prefs().speak) say([last.text, ...last.actions.map((a) => describeAction(a).title + ".")].filter(Boolean).join(" "));
  }, [last?.id]);

  if (off) {
    return (
      <div className="view"><header className="top"><h1>Coach</h1></header>
        <section className="panel notice" data-testid="coach-off"><h2>The coach isn't set up yet</h2>
          {blocked ? <p>Run the database update on Insights first.</p> : <><p>It needs a Claude API key, added in Vercel as <b>ANTHROPIC_API_KEY</b>. Each message costs a small amount, so it stays off until you choose to turn it on.</p><p>Everything else in the app works without it.</p>
            <button className="btn" onClick={() => void Api.checkStatus()}>Check again</button></>}
        </section>
        {messages.slice(-shown).map((m) => <Message key={m.id} m={m} />)}
      </div>
    );
  }
  const waiting = last?.role === "user" && !sending, today = todayDate(), advised = suggestedNow(today).length;
  const open = Store.workoutsNewestFirst().find((w) => w.date === today && !w.completed && !w.legacy && w.sessionKey && Store.hasContent(w));
  const send = (t: string) => {
    if ((!t.trim() && !attach.files.length) || sending || attach.busy) return;
    hush();
    if (Store.prefs().speak) wakeVoice();
    Api.send(t, attach.files); setText(""); attach.clear(); mic.quiet();
  };
  const quick = (q: (typeof QUICK)[number]) => { if (!q.finish) return send(q.text); setText(q.text); box.current?.focus(); };
  const speak = Store.prefs().speak, showMic = mic.shown && (mic.on || (!text.trim() && !attach.files.length));
  const pct = status.state === "ready" && status.limit ? Math.min(100, Math.round(status.spent / status.limit * 100)) : null;

  return (
    <div className="view coach" ref={newest.view}>
      <header className="top"><div><h1>Coach</h1>{pct != null && <p className="dim">{pct}% of today's limit used</p>}</div>
        {canSpeak && !Store.needsStage1() && <button className="iconbtn" aria-pressed={speak} aria-label="Read replies out loud" data-testid="speak" onClick={() => { if (speak) hush(); else wakeVoice(); Store.setPrefs({ speak: !speak }); toast(speak ? "Replies won't be read out" : "Replies will be read out"); }}>{speak ? ICONS.sound() : ICONS.mute()}</button>}
        {open && <a className="btn small" href={"#/session/" + encodeURIComponent(open.sessionKey!)} data-testid="back-to-session">Back to {open.title}</a>}</header>
      {status.state === "problem" && <p className="outcome bad" role="alert">{status.message} <button className="link" onClick={() => void Api.checkStatus()}>Try again</button></p>}
      {!messages.length && <div className="ideas"><p>Tell me what you did or ate, ask about your training, or say what isn't working. The paperclip sends a photo, screenshot, PDF or export.</p><p>Nothing is saved until you confirm it, and you can undo it.</p>
        {IDEAS.map((i) => <button key={i} className="alt" onClick={() => { setText(i); box.current?.focus(); }}>{i}</button>)}
        {advised > 0 && <button className="btn" data-testid="open-cards" onClick={() => setAdvice(true)}>{advised === 1 ? "See 1 suggestion" : "See " + advised + " suggestions"}</button>}</div>}
      {messages.length > shown && <button className="btn quiet" data-testid="earlier" onClick={() => { newest.hold(); setShown(shown + PAGE); }}>Show earlier messages</button>}
      <div className="talk" aria-live="polite">
        {messages.slice(-shown).map((m) => <Message key={m.id} m={m} />)}
        {sending && <p className="bubble them thinking">{Api.isBuilding() ? "Working on your plan. This can take a minute or two, so keep the app open." : Api.lookingAt() ? "Looking through " + Api.lookingAt() + "…" : last && Api.filesOf(last.id).length ? "Reading what you sent…" : "Thinking…"}</p>}
        {waiting && <p className="outcome bad" role="alert">{problem || "That message didn't get a reply."} <button className="link" onClick={() => void Api.ask()}>Ask again</button></p>}
      </div>
      <form className="composer" ref={newest.box} onSubmit={(e) => { e.preventDefault(); send(text); }}>
        {newest.away && <button type="button" className={"tonewest" + (newest.unread ? " unread" : "")} data-testid="to-newest" aria-label={newest.unread ? "New reply. Go to it" : "Go to the newest message"} onClick={newest.down}>{newest.unread && "New reply"}{ICONS.down()}</button>}
        {messages.length > 0 && !text && !mic.on && !sending && !attach.row && <div className="chips" role="group" aria-label="Quick questions">{advised > 0 && <button type="button" className="hot" data-testid="open-cards" onClick={() => setAdvice(true)}>{advised === 1 ? "1 suggestion" : advised + " suggestions"}</button>}{QUICK.map((q) => <button type="button" key={q.name} onClick={() => quick(q)}>{q.name}</button>)}</div>}
        {(attach.says || mic.says) && <p className="dim" role="status">{attach.says || mic.says}</p>}
        {attach.row}{attach.button}{attach.rest}
        <textarea ref={box} className="field" rows={Math.min(5, text.split("\n").length + Math.floor(text.length / 42))} value={text} maxLength={5000} placeholder={mic.on ? "Listening…" : attach.files.length ? "Say what it is, if you like" : "Message your coach"} aria-label="Message your coach" data-testid="coach-input"
          onChange={(e) => setText(e.target.value)} onPaste={(e) => { const f = Array.from(e.clipboardData.files); if (f.length) { e.preventDefault(); void attach.add(f); } }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(hover: hover)").matches) { e.preventDefault(); send(text); } }} />
        {/* The keys matter: without them React turns the one button into the other, and the tap that stops the mic also sends. */}
        {showMic ? <button key="mic" type="button" className={"sendbtn " + (mic.on ? "hearing" : "mic")} aria-label={mic.on ? "Stop listening" : "Speak your message"} aria-pressed={mic.on} disabled={sending} data-testid="mic" onClick={mic.tap}>{mic.on ? ICONS.stop() : ICONS.mic()}</button>
          : <button key="send" className="sendbtn" aria-label="Send" disabled={(!text.trim() && !attach.files.length) || sending || attach.busy} data-testid="coach-send">{ICONS.send()}</button>}
      </form>
      {advice && <SuggestionsSheet today={today} call onClose={() => setAdvice(false)} />}
    </div>
  );
}

function Message({ m }: { m: Store.ChatMessage }) {
  const ready = m.actions.filter((a) => a.status === "proposed" && !actionProblem(a));
  const all = () => {
    let bad = "";
    for (const a of ready) try { carryOut(a); } catch (e) { bad ||= (e as Error).message; }
    Store.saveChatMessage(m);
    if (bad) toast(bad);
  };
  const { words, files } = m.role === "user" ? splitNote(m.text) : { words: m.text, files: "" }, pictures = files ? Api.filesOf(m.id).filter((f) => f.url) : [];
  return <>
    {files && <p className="sentfiles" data-testid="sent-files">{pictures.map((f) => <img key={f.id} src={f.url} alt="A photo you sent" />)}<span>{ICONS.attach()}{files}</span></p>}
    {words && <p className={"bubble " + (m.role === "user" ? "me" : "them")}>{words}</p>}
    {m.actions.map((a) => <Card key={a.id} m={m} a={a} />)}
    {ready.length > 1 && <button className="btn primary wide" data-testid="confirm-all" onClick={all}>Confirm all {ready.length}</button>}
  </>;
}

const NOW: Partial<Record<ChatAction["status"], string>> = { dismissed: "Not done", undone: "Undone", replaced: "Replaced by a newer card" };
function Card({ m, a }: { m: Store.ChatMessage; a: ChatAction }) {
  const d = describeAction(a), bad = a.status === "proposed" ? actionProblem(a) : null;
  const act = (go: (a: ChatAction) => void) => () => { try { go(a); } catch (e) { toast((e as Error).message); return; } Store.saveChatMessage(m); };
  return (
    <div className={"proposal " + a.status} data-testid="proposal">
      <h2>{d.title}</h2>
      {d.lines.map((l, i) => <p key={i}>{l}</p>)}
      {!!d.more?.length && <details className="old"><summary>See every session</summary>{d.more.map((x) => <div key={x.title}><h3>{x.title}</h3>{x.lines.map((l, i) => <p className="dim" key={i}>{l}</p>)}</div>)}</details>}
      {!!d.warn?.length && (a.status === "proposed" || a.status === "confirmed") && <div className="outcome bad" role="alert" data-testid="card-warning">{d.warn.map((l) => <p key={l}>{l}</p>)}</div>}
      {a.status === "confirmed" ? <div className="after"><p className="ok">{d.done}</p>{a.undo && <button className="link" data-testid="card-undo" onClick={act(takeBack)}>Undo</button>}</div>
        : a.status !== "proposed" ? <div className="after"><p className="dim">{NOW[a.status]}</p>{a.status !== "replaced" && <button className="link" onClick={act(carryOut)}>{a.status === "undone" ? "Do it again" : "Do it after all"}</button>}</div>
        : bad ? <div className="after"><p className="bad">{bad}</p><button className="link" onClick={act(turnDown)}>Clear</button></div>
        : <div className="row"><button className="btn primary" onClick={act(carryOut)} data-testid="confirm">{d.confirm}</button><button className="btn" onClick={act(turnDown)}>No</button></div>}
    </div>
  );
}
