import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, configProblem } from "./lib/supabase";
import * as Store from "./data/store";
import { FailedBanner, ICONS, SaveStatus, useHash, useStore } from "./components/common";
import { LoginView } from "./views/Login";
import { WeekView } from "./views/Week";
import { SessionView } from "./views/Session";
import { HistoryView } from "./views/History";
import { ProgressView } from "./views/Progress";
import { SettingsView } from "./views/Settings";
import { APP_VERSION } from "./pwa";

const TABS = [
  { id: "week", label: "Week", hash: "#/week", icon: ICONS.week },
  { id: "history", label: "History", hash: "#/history", icon: ICONS.history },
  { id: "charts", label: "Progress", hash: "#/charts", icon: ICONS.charts },
  { id: "settings", label: "Settings", hash: "#/settings", icon: ICONS.settings },
];

export function App() {
  if (configProblem) return <Shell><ConfigProblem message={configProblem} /></Shell>;
  return <SignedInGate />;
}

function Shell({ children, tabs }: { children: React.ReactNode; tabs?: string }) {
  return (
    <main id="app" className={tabs ? "has-tabs" : ""}>
      {children}
      {tabs && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <a key={t.id} className={"tab" + (tabs === t.id ? " active" : "")} href={t.hash}>
              <span className="tab-ic">{t.icon()}</span><span className="tab-lab">{t.label}</span>
            </a>
          ))}
        </nav>
      )}
    </main>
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

  if (session === undefined) return <Shell><Centered text="Starting…" /></Shell>;
  if (!session) return <Shell><LoginView /></Shell>;

  const phase = Store.getPhase();
  if (phase === "loading" || phase === "signed-out") return <Shell><Centered text="Loading your data from the database…" /></Shell>;
  if (phase === "error") {
    return (
      <Shell>
        <div className="view">
          <header className="page-head"><h1>Can't load your data</h1></header>
          <div className="setting-block card">
            <div className="hint danger-hint" role="alert">{Store.getLoadError()}</div>
            <p className="hint">Nothing has been lost — your data is in the database. This screen just couldn't reach it.</p>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button className="btn accent-btn" onClick={() => void Store.load(session.user)}>Try again</button>
              <button className="btn" onClick={() => void supabase.auth.signOut()}>Sign out</button>
            </div>
          </div>
          <p className="version">Version {APP_VERSION}</p>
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
    case "session": content = <SessionView id={r.arg} />; tab = undefined; break;
    case "history": content = <HistoryView />; break;
    case "charts": content = <ProgressView />; break;
    case "settings": content = <SettingsView />; break;
    default: content = <WeekView />; tab = "week";
  }
  return (
    <Shell tabs={tab}>
      <SaveStatus />
      <FailedBanner />
      {content}
    </Shell>
  );
}

function Centered({ text }: { text: string }) {
  return <div className="view centered"><div className="empty-big">{text}</div></div>;
}

function ConfigProblem({ message }: { message: string }) {
  return (
    <div className="view">
      <header className="page-head"><h1>Setup needed</h1></header>
      <div className="setting-block card">
        <div className="hint danger-hint" role="alert">{message}</div>
        <p className="hint">Add the two environment variables in Vercel (Project → Settings → Environment Variables), then redeploy. See the README.</p>
      </div>
      <p className="version">Version {APP_VERSION}</p>
    </div>
  );
}
