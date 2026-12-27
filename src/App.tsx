import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, configProblem } from "./lib/supabase";
import * as Store from "./data/store";
import { FailedBanner, ICONS, SaveStatus, useHash, useStore } from "./components/common";
import { LoginView } from "./views/Login";
import { TodayView } from "./views/Today";
import { SessionView } from "./views/Session";
import { PlanView } from "./views/Plan";
import { CoachView } from "./views/Coach";
import { HistoryView, LogView } from "./views/History";
import { ProgressView } from "./views/Progress";
import { SettingsView } from "./views/Settings";
import { APP_VERSION } from "./pwa";

const TABS = [
  { id: "today", label: "Today", icon: ICONS.today },
  { id: "plan", label: "Plan", icon: ICONS.plan },
  { id: "coach", label: "Coach", icon: ICONS.coach },
  { id: "history", label: "History", icon: ICONS.history },
  { id: "progress", label: "Progress", icon: ICONS.progress },
];

export function App() {
  if (configProblem) return <Shell><ConfigProblem message={configProblem} /></Shell>;
  return <SignedInGate />;
}

function Shell({ children, tab }: { children: React.ReactNode; tab?: string }) {
  return (
    <>
      <main id="app" className={tab ? "has-tabs" : ""}>{children}</main>
      {tab && (
        <nav className="tabbar" aria-label="Main">
          {TABS.map((t) => (
            <a key={t.id} className="tab" aria-current={tab === t.id ? "page" : undefined} href={"#/" + t.id}>{t.icon()}<span>{t.label}</span></a>
          ))}
        </nav>
      )}
    </>
  );
}

function SignedInGate() {
  useStore();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Load (or reset) the data whenever the signed-in person changes.
  const uid = session?.user.id;
  useEffect(() => {
    if (session === undefined) return;
    if (!session) { Store.signedOut(); return; }
    if (Store.getUserId() !== session.user.id) void Store.load(session.user);
  }, [uid, session === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  if (session === undefined) return <Shell><Splash text="Starting…" /></Shell>;
  if (!session) return <Shell><LoginView /></Shell>;

  const phase = Store.getPhase();
  if (phase === "loading" || phase === "signed-out") return <Shell><Splash text="Loading your data…" /></Shell>;
  if (phase === "error") {
    return (
      <Shell>
        <div className="view">
          <header className="top"><h1>Can't load your data</h1></header>
          <p className="outcome bad" role="alert">{Store.getLoadError()}</p>
          <p>Nothing has been lost. Your data is in the database, and this screen just couldn't reach it.</p>
          <div className="row">
            <button className="btn primary" onClick={() => void Store.load(session.user)}>Try again</button>
            <button className="btn" onClick={() => void supabase.auth.signOut()}>Sign out</button>
          </div>
          <p className="dim">Version {APP_VERSION}</p>
        </div>
      </Shell>
    );
  }
  return <Main />;
}

function Main() {
  const r = useHash();
  useEffect(() => { window.scrollTo(0, 0); }, [r.name, r.arg]);
  let content: React.ReactNode, tab: string | undefined = r.name;
  switch (r.name) {
    case "session": content = <SessionView key={r.arg} id={r.arg} />; tab = undefined; break;
    case "log": content = <LogView id={r.arg} />; tab = "history"; break;
    case "plan": content = <PlanView id={r.arg} />; break;
    case "coach": content = <CoachView />; break;
    case "history": content = <HistoryView />; break;
    case "progress": case "charts": content = <ProgressView />; tab = "progress"; break;
    case "settings": content = <SettingsView />; break;
    default: content = <TodayView />; tab = "today";
  }
  return <Shell tab={tab}><SaveStatus /><FailedBanner />{content}</Shell>;
}

function Splash({ text }: { text: string }) {
  return <div className="view splash"><p className="wordmark">FAT2FIT</p><p className="dim">{text}</p></div>;
}

function ConfigProblem({ message }: { message: string }) {
  return (
    <div className="view">
      <header className="top"><h1>Setup needed</h1></header>
      <p className="outcome bad" role="alert">{message}</p>
      <p>Add the two environment variables in Vercel (Project, Settings, Environment Variables), then redeploy. See the README.</p>
      <p className="dim">Version {APP_VERSION}</p>
    </div>
  );
}
