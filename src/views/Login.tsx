import { useState } from "react";
import { supabase, friendlyError } from "../lib/supabase";
import { APP_VERSION } from "../pwa";

/** Email + password only. There is deliberately no sign-up form: the one account is
    created in the Supabase dashboard and public sign-ups are switched off there. */
export function LoginView() {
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
    <div className="view view-login">
      <header className="page-head"><h1>Training Ledger</h1><p className="page-sub">Sign in to load your training log.</p></header>
      <form className="setting-block card login-form" onSubmit={submit}>
        <label className="fld-label" htmlFor="email">Email</label>
        <input id="email" className="text-input" type="email" autoComplete="username" inputMode="email" autoCapitalize="none"
          value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="fld-label" htmlFor="password">Password</label>
        <input id="password" className="text-input" type="password" autoComplete="current-password"
          value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <div className="hint danger-hint" role="alert">{error}</div>}
        <button className="cta cta-done" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="version">Version {APP_VERSION}</p>
    </div>
  );
}
