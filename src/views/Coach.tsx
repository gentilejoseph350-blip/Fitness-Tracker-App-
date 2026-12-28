import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as Store from "../data/store";
import * as Api from "../data/coachApi";
import { ICONS, toast, useStore } from "../components/common";
import { actionProblem, carryOut, describeAction, type ChatAction } from "../coach/actions";

const IDEAS = ["What should I do today?", "Bench 80 for 3 sets of 8, last set was a grind", "Back squats are hurting my knee"];

export function CoachView() {
  useStore();
  useSyncExternalStore(Api.subscribe, Api.getTick);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const blocked = Store.needsUpdate();
  useEffect(() => { if (!blocked) void Api.checkStatus(); }, [blocked]);
  const status = Api.getStatus(), messages = Store.chatMessages(), sending = Api.isSending(), problem = Api.getProblem();
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length, sending]);

  if (blocked || status.state === "off") {
    return (
      <div className="view"><header className="top"><h1>Coach</h1></header>
        <section className="panel notice" data-testid="coach-off"><h2>The coach isn't set up yet</h2>
          {blocked ? <p>Run the database update on the Today screen first.</p> : <><p>It needs a Claude API key, added in Vercel as <b>ANTHROPIC_API_KEY</b>. Each message costs a small amount, so it stays off until you choose to turn it on.</p><p>Everything else in the app works without it.</p>
            <button className="btn" onClick={() => void Api.checkStatus()}>Check again</button></>}
        </section>
        {messages.map((m) => <Message key={m.id} m={m} />)}
      </div>
    );
  }
  const waiting = messages[messages.length - 1]?.role === "user" && !sending;
  const send = (t: string) => { if (!t.trim() || sending) return; Api.send(t); setText(""); };
  const pct = status.state === "ready" && status.limit ? Math.min(100, Math.round(status.spent / status.limit * 100)) : null;

  return (
    <div className="view coach">
      <header className="top"><h1>Coach</h1>{pct != null && <p className="dim">{pct}% of today's limit used</p>}</header>
      {status.state === "problem" && <p className="outcome bad" role="alert">{status.message} <button className="link" onClick={() => void Api.checkStatus()}>Try again</button></p>}
      {!messages.length && <div className="ideas"><p>Tell me what you did, ask about your training, or say what isn't working. Nothing is saved until you confirm it.</p>
        {IDEAS.map((i) => <button key={i} className="alt" onClick={() => setText(i)}>{i}</button>)}</div>}
      <div className="talk" aria-live="polite">
        {messages.map((m) => <Message key={m.id} m={m} />)}
        {sending && <p className="bubble them thinking">Thinking…</p>}
        {waiting && <p className="outcome bad" role="alert">{problem || "That message didn't get a reply."} <button className="link" onClick={() => void Api.ask()}>Ask again</button></p>}
      </div>
      <div ref={end} />
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea className="field" rows={Math.min(5, text.split("\n").length + Math.floor(text.length / 42))} value={text} maxLength={5000} placeholder="Message your coach" aria-label="Message your coach" data-testid="coach-input"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(hover: hover)").matches) { e.preventDefault(); send(text); } }} />
        <button className="sendbtn" aria-label="Send" disabled={!text.trim() || sending} data-testid="coach-send">{ICONS.send()}</button>
      </form>
    </div>
  );
}

function Message({ m }: { m: Store.ChatMessage }) {
  return <>{m.text && <p className={"bubble " + (m.role === "user" ? "me" : "them")}>{m.text}</p>}{m.actions.map((a) => <Card key={a.id} m={m} a={a} />)}</>;
}

function Card({ m, a }: { m: Store.ChatMessage; a: ChatAction }) {
  const d = describeAction(a), bad = a.status === "proposed" ? actionProblem(a) : null;
  const answer = (status: ChatAction["status"]) => {
    try { if (status === "confirmed") carryOut(a); } catch (e) { toast((e as Error).message); return; }
    a.status = status;
    Store.saveChatMessage(m);
  };
  return (
    <div className={"proposal " + a.status} data-testid="proposal">
      <h2>{d.title}</h2>
      {d.lines.map((l, i) => <p key={i}>{l}</p>)}
      {a.status === "confirmed" ? <p className="ok">{d.done}</p> : a.status === "dismissed" ? <p className="dim">Not done</p> : bad ? <p className="bad">{bad}</p>
        : <div className="row"><button className="btn primary" onClick={() => answer("confirmed")} data-testid="confirm">{d.confirm}</button><button className="btn" onClick={() => answer("dismissed")}>No</button></div>}
    </div>
  );
}
