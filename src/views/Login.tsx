import { useState } from "react";
import { supabase, friendlyError } from "../lib/supabase";
import { APP_VERSION } from "../pwa";
import * as Store from "../data/store";
import { useStore } from "../components/common";

/** Email + password only. There is deliberately no sign-up form: the one account is
    created in the Supabase dashboard and public sign-ups are switched off there. */
export function LoginView() {
  useStore();
  const kept = Store.heldAfterSignOut();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (err) setError(/invalid login/i.test(err.message) ? "Wrong email or password." : friendlyError(err));
    } catch (ex) {
      setError(friendlyError(ex));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="view login">
      <h1 className="wordmark">FAT2FIT</h1>
      {kept > 0 && <p className="outcome" role="status">Your login ran out. {kept === 1 ? "1 entry is" : kept + " entries are"} safe on this device and will go up when you sign in.</p>}
      <form onSubmit={submit}>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" className="field" type="email" autoComplete="username" inputMode="email" autoCapitalize="none"
          value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="label" htmlFor="password">Password</label>
        <input id="password" className="field" type="password" autoComplete="current-password"
          value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="outcome bad" role="alert">{error}</p>}
        <button className="btn primary big wide" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="dim">Version {APP_VERSION}</p>
    </div>
  );
}
