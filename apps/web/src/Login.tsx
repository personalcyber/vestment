import { useEffect, useState } from "react";
import { Modal, Button } from "./ui/index.ts";
import { Logo } from "./Logo.tsx";
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { api, ApiError } from "./api.ts";
import { ImportForm } from "./Migrate.tsx";

type PasskeyStatus = { available: boolean; reason?: string };
/** Can this browser and this address use passkeys? The server decides about the address; the browser about WebAuthn. */
export function usePasskeys(): PasskeyStatus | null {
  const [st, setSt] = useState<PasskeyStatus | null>(null);
  useEffect(() => { api.get<PasskeyStatus>("/api/auth/passkeys/status").then((s) => setSt(browserSupportsWebAuthn() ? s : { available: false, reason: "This browser does not support passkeys." })).catch(() => setSt({ available: false })); }, []);
  return st;
}
export async function addPasskey(name: string) {
  const o = await api.post<{ options: any; challengeId: string }>("/api/auth/passkeys/register/options");
  const response = await startRegistration({ optionsJSON: o.options });
  await api.post("/api/auth/passkeys/register/verify", { challengeId: o.challengeId, response, name });
}
async function passkeyLogin() {
  const o = await api.post<{ options: any; challengeId: string }>("/api/auth/passkeys/login/options");
  const response = await startAuthentication({ optionsJSON: o.options });
  await api.post("/api/auth/passkeys/login/verify", { challengeId: o.challengeId, response });
}
const passkeyMessage = (e: unknown) => (e instanceof ApiError ? e.message : (e as Error)?.name === "NotAllowedError" ? "The passkey request was cancelled or timed out." : (e as Error).message);

export function Auth({ mode, onDone, invite }: { mode: "setup" | "login"; onDone: () => void; invite?: string | null }) {
  const [username, setU] = useState(""); const [password, setP] = useState(""); const [error, setError] = useState(""); const [token, setToken] = useState("");
  const [step, setStep] = useState<{ challenge: string } | null>(null); const [code, setCode] = useState(""); const [useRecovery, setUseRecovery] = useState(false); const [busy, setBusy] = useState(false);
  const [inv, setInv] = useState<{ role: string; reset: boolean; username: string | null } | "bad" | null>(null);
  const passkeys = usePasskeys(); const [restore, setRestore] = useState(false); useEffect(() => { if (mode === "login") setRestore(false); }, [mode]);
  useEffect(() => { if (invite) api.get<any>(`/api/invites/${invite}`).then(setInv).catch(() => setInv("bad")); }, [invite]);
  const done = () => { if (invite) history.replaceState(null, "", location.pathname + location.hash); onDone(); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      if (invite && inv && inv !== "bad") { await api.post(`/api/invites/${invite}/accept`, { username: inv.reset ? undefined : username, password }); return done(); }
      const r = await api.post<{ apiToken?: string; mfaRequired?: boolean; challenge?: string }>(`/api/auth/${mode}`, { username, password });
      if (r.apiToken) setToken(r.apiToken); else if (r.mfaRequired && r.challenge) setStep({ challenge: r.challenge }); else onDone();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  const second = async (e: React.FormEvent) => {
    e.preventDefault(); setError(""); setBusy(true);
    try { await api.post("/api/auth/login/mfa", { challenge: step!.challenge, ...(useRecovery ? { recoveryCode: code } : { code }) }); onDone(); }
    catch (err) { const m = (err as Error).message; setError(m); if (/too long|Start again/i.test(m)) { setStep(null); setCode(""); } } finally { setBusy(false); }
  };
  const withPasskey = async () => { setError(""); setBusy(true); try { await passkeyLogin(); onDone(); } catch (err) { setError(passkeyMessage(err)); } finally { setBusy(false); } };

  if (token) return (
    <div className="center auth"><div className="card narrow">
      <h2>Save your API token</h2>
      <p>This token lets scripts and AI assistants call the API and MCP server as you. It is shown <b>once</b>; you can create more under Account → Security.</p>
      <code className="token">{token}</code>
      <Button variant="primary" onClick={onDone}>I've saved it — continue</Button>
    </div></div>
  );
  if (invite && inv === "bad") return <div className="center auth"><div className="card narrow"><h1 className="brand"><Logo size={44} />Vestment</h1><p className="error" role="alert">This invitation is not valid any more. Ask the person who invited you for a new link.</p><a className="btn" href={location.pathname}>Go to sign in</a></div></div>;
  if (step) return (
    <div className="center auth"><form className="card narrow" onSubmit={second}>
      <h1>Two-step verification</h1>
      <p className="muted">{useRecovery ? "Enter one of your recovery codes." : "Enter the 6-digit code from your authenticator app."}</p>
      <label>{useRecovery ? "Recovery code" : "Code"}<input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" inputMode={useRecovery ? "text" : "numeric"} autoFocus required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <Button variant="primary" type="submit" disabled={busy}>Verify</Button>
      <Button variant="link" type="button" onClick={() => { setUseRecovery(!useRecovery); setCode(""); setError(""); }}>{useRecovery ? "Use my authenticator app" : "Use a recovery code"}</Button>
    </form></div>
  );
  const joining = invite && inv && inv !== "bad";
  if (restore) return (<div className="center auth"><div className="card narrow"><h1 className="brand"><Logo size={44} />Vestment</h1><p className="muted">Restore everything from a bundle exported by your other Vestment install. It brings the owner account with it.</p>
    <ImportForm setup onDone={() => setTimeout(onDone, 1500)} /><Button variant="link" type="button" onClick={() => setRestore(false)}>Back</Button></div></div>);
  return (
    <div className="center auth"><form className="card narrow" onSubmit={submit}>
      <h1 className="brand"><Logo size={44} />Vestment</h1>
      <p className="muted">{joining ? (inv.reset ? `Choose a new password for ${inv.username}.` : "You have been invited. Choose a username and password.") : mode === "setup" ? "Create the owner account (username + password, min 10 characters)." : "Sign in"}</p>
      {!(joining && inv.reset) && <label>Username<input value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" required minLength={3} /></label>}
      <label>{joining && inv.reset ? "New password" : "Password"}<input type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete={mode === "setup" || joining ? "new-password" : "current-password"} required minLength={mode === "setup" || joining ? 10 : 1} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <Button variant="primary" type="submit" disabled={busy}>{joining ? "Create my account" : mode === "setup" ? "Create account" : "Sign in"}</Button>
      {mode === "setup" && !joining && <Button variant="link" type="button" onClick={() => setRestore(true)}>Moving from another install? Restore a migration bundle</Button>}
      {mode === "login" && !joining && passkeys?.available && <><p className="muted small center-text">or</p><Button type="button" disabled={busy} onClick={withPasskey}>Sign in with a passkey</Button></>}
      {mode === "login" && !joining && passkeys && !passkeys.available && passkeys.reason && <p className="muted small" data-testid="passkey-note">Passkeys are not available here: {passkeys.reason}</p>}
    </form></div>
  );
}

/** Asked for by a request that needs a recent sign-in. Resolves true once the password (and code, if two-step is on) was accepted. */
export function ReauthDialog({ onResult }: { onResult: (ok: boolean) => void }) {
  const [password, setPassword] = useState(""); const [code, setCode] = useState(""); const [needCode, setNeedCode] = useState(false); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await api.post("/api/auth/reauth", { password, ...(code ? { code } : {}) }); onResult(true); }
    catch (err) { if (err instanceof ApiError && err.body.code === "mfa_required") { setNeedCode(true); setError("Enter the code from your authenticator app too."); } else setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal label="Confirm it is you" size="sm" onClose={() => onResult(false)}><form onSubmit={go}>
      <h2>Confirm it is you</h2><p className="muted small">This needs a recent sign-in. Enter your password to continue.</p>
      <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus required /></label>
      {needCode && <label>Code or recovery code<input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" required /></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><Button variant="primary" type="submit" disabled={busy}>Continue</Button><Button type="button" onClick={() => onResult(false)}>Cancel</Button></div>
    </form></Modal>
  );
}
