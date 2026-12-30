import { useEffect, useLayoutEffect, useState } from "react";
import { configProblem, PROJECT, storedPerson, TEST_COPY, watchPerson, type Person } from "./lib/supabase";
import * as Store from "./data/store";
import { FailedBanner, ICONS, OfflineNote, SaveStatus, useHash, useStore } from "./components/common";
import { LoginView } from "./views/Login";
import { InsightsView } from "./views/Insights";
import { EatingView } from "./views/Eating";
import { AddView, FoodView } from "./views/Food";
import { SessionView } from "./views/Session";
import { DoneView } from "./views/Done";
import { PlanView } from "./views/Plan";
import { ChangesView } from "./views/Changes";
import { MusclesView } from "./views/Muscles";
import { CoachView } from "./views/Coach";
import { HistoryView, LogView } from "./views/History";
import { ProgressView } from "./views/Progress";
import { LiftsView } from "./views/Lifts";
import { ReviewView } from "./views/Review";
import { GarminView } from "./views/Garmin";
import { BodyView } from "./views/Body";
import { PhotosView } from "./views/Photos";
import { SettingsView, signOutAfterAsking } from "./views/Settings";
import { FreshView } from "./views/Fresh";
import { ShareView } from "./views/Share";
import { APP_VERSION } from "./pwa";

const TABS = [
  { id: "insights", label: "Insights", icon: ICONS.insights },
  { id: "progress", label: "Progress", icon: ICONS.progress },
  { id: "coach", label: "Coach", icon: ICONS.coach },
  { id: "plan", label: "Plan", icon: ICONS.plan },
  { id: "food", label: "Food", icon: ICONS.food },
];

export function App() {
  if (configProblem) return <Shell><ConfigProblem message={configProblem} /></Shell>;
  return <SignedInGate />;
}

function Shell({ children, tab }: { children: React.ReactNode; tab?: string }) {
  return (
    <>
      {TEST_COPY && <p className="testcopy" role="note">TEST COPY, using the database “{PROJECT}”. Don't log real training here.</p>}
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
  // Read from the phone, so the app opens with no signal too.
  const [person, setPerson] = useState<Person | null>(storedPerson);
  useEffect(() => watchPerson((p) => setPerson((was) => (was?.id === p?.id ? was : p))), []);

  // Load (or reset) the data whenever the signed-in person changes.
  useEffect(() => {
    if (!person) Store.signedOut();
    else if (Store.getUserId() !== person.id) void Store.load(person);
  }, [person]);

  if (!person) return <Shell><LoginView /></Shell>;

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
            <button className="btn primary" onClick={() => void Store.load(person)}>Try again</button>
            <button className="btn" onClick={() => void signOutAfterAsking()}>Sign out</button>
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
  // Every screen starts at the top, apart from the chat, which opens at its newest message.
  useLayoutEffect(() => { if (r.name !== "coach") window.scrollTo(0, 0); }, [r.name, r.arg]);
  let content: React.ReactNode, tab: string | undefined = r.name;
  switch (r.name) {
    case "session": content = <SessionView key={r.arg} id={r.arg} />; tab = undefined; break;
    case "done": content = <DoneView key={r.arg} id={r.arg} />; tab = undefined; break;
    case "food": content = <FoodView date={r.arg} />; break;
    case "add": content = <AddView key={r.arg} arg={r.arg} />; tab = undefined; break;
    case "eating": content = <EatingView arg={r.arg} />; tab = "food"; break;
    case "log": content = <LogView id={r.arg} />; tab = "progress"; break;
    case "plan": content = <PlanView id={r.arg} />; break;
    case "coach": content = <CoachView key={r.arg} start={r.arg} />; break;
    case "history": content = <HistoryView />; tab = "progress"; break;
    case "body": content = <BodyView />; tab = "progress"; break;
    case "photos": content = <PhotosView />; tab = "progress"; break;
    case "muscles": content = <MusclesView arg={r.arg} />; tab = "progress"; break;
    case "changes": content = <ChangesView />; tab = "settings"; break;
    case "lifts": content = <LiftsView />; tab = "progress"; break;
    case "review": content = <ReviewView />; tab = "progress"; break;
    case "garmin": content = <GarminView />; tab = "progress"; break;
    case "progress": case "charts": content = <ProgressView arg={r.arg} />; tab = "progress"; break;
    case "share": content = <ShareView key={r.arg} arg={r.arg} />; tab = undefined; break;
    case "settings": content = <SettingsView />; break;
    case "fresh": content = <FreshView />; tab = "settings"; break;
    default: content = <InsightsView />; tab = "insights";   // "#/today" too, its old name
  }
  return <Shell tab={tab}><SaveStatus /><FailedBanner /><OfflineNote />{content}</Shell>;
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
