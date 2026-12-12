import { useCallback, useEffect, useState } from "react";
import { confirmDialog, promptDialog, Banner, EmptyState, Button } from "./ui/index.ts";
import { api, type Me } from "./api.ts";
import { addPasskey, usePasskeys } from "./Login.tsx";

type Sec = { password: boolean; totp: boolean; recoveryLeft: number; passkeys: { id: string; name: string; created: number; lastUsed: number | null }[]; sessions: { id: string; created: number; lastSeen: number | null; ua: string | null; method: string; current: boolean }[] };
type Tok = { id: string; name: string; scope: string; created: number; expires: number | null; lastUsed: number | null };
type Act = { id: number; ts: number; action: string; outcome: string; detail: any };
const when = (t: number | null) => (t ? new Date(t).toLocaleString() : "never");
const device = (ua: string | null) => { const u = ua ?? ""; const b = /Edg\//.test(u) ? "Edge" : /Chrome\//.test(u) ? "Chrome" : /Firefox\//.test(u) ? "Firefox" : /Safari\//.test(u) ? "Safari" : "Browser"; const o = /Windows/.test(u) ? "Windows" : /Mac OS/.test(u) ? "macOS" : /Android/.test(u) ? "Android" : /iPhone|iPad/.test(u) ? "iOS" : /Linux/.test(u) ? "Linux" : ""; return o ? `${b} on ${o}` : b; };

/** Passwords, two-step verification, passkeys, sessions, API tokens and recent activity. Rendered as the account Security page, and inline on the screen that requires two-step setup. */
export function Security({ me }: { me: Me }) {
  const [sec, setSec] = useState<Sec | null>(null); const [tokens, setTokens] = useState<Tok[]>([]); const [act, setAct] = useState<Act[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const passkeys = usePasskeys();
  const load = useCallback(async () => { setSec(await api.get<Sec>("/api/auth/security")); setTokens(await api.get<Tok[]>("/api/tokens")); setAct((await api.get<{ items: Act[] }>("/api/auth/activity?limit=15")).items); }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, ok?: string) => { setMsg(null); try { await fn(); if (ok) setMsg({ ok: true, text: ok }); await load(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } };

  // ---- authenticator app ----
  const [enrol, setEnrol] = useState<{ secret: string; qrSvg: string } | null>(null); const [code, setCode] = useState(""); const [codes, setCodes] = useState<string[] | null>(null);
  const begin = () => run(async () => setEnrol(await api.post("/api/auth/totp/begin")));
  const confirm = (e: React.FormEvent) => { e.preventDefault(); void run(async () => { const r = await api.post<{ recoveryCodes: string[] }>("/api/auth/totp/confirm", { code }); setCodes(r.recoveryCodes); setEnrol(null); setCode(""); }); };
  // ---- passkeys ----
  const [pkName, setPkName] = useState("");
  // ---- tokens ----
  const [tk, setTk] = useState({ name: "", scope: "full", days: "" }); const [newTok, setNewTok] = useState<string | null>(null);

  return (
    <section className="wspage sec" aria-labelledby="sec-h">
      <h2 id="sec-h">Security</h2><p className="muted small">Signed in as <b>{me.username}</b> ({me.role}).</p>
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
      {codes && <Banner tone="warn" role="alert"><b>Save your recovery codes</b><p className="small">Each works once if you lose your authenticator app. They are shown only now.</p><pre className="token">{codes.join("\n")}</pre>
        <div className="row"><Button onClick={() => void navigator.clipboard?.writeText(codes.join("\n"))}>Copy</Button><Button variant="primary" onClick={() => setCodes(null)}>I have saved them</Button></div></Banner>}

      <h3>Two-step verification (authenticator app)</h3>
      {sec?.totp ? <>
        <p className="small">On. {sec.recoveryLeft} recovery code{sec.recoveryLeft === 1 ? "" : "s"} left.</p>
        <div className="row wrap"><Button onClick={() => run(async () => setCodes((await api.post<{ recoveryCodes: string[] }>("/api/auth/recovery/regenerate")).recoveryCodes))}>New recovery codes</Button>
          <Button variant="danger" onClick={async () => { if (await confirmDialog({ message: "Turn off two-step verification?", confirmLabel: "Turn off", danger: true })) run(() => api.del("/api/auth/totp"), "Two-step verification is off."); }}>Turn off</Button></div>
      </> : enrol ? (
        <form onSubmit={confirm} className="stack">
          <p className="small">Scan this with an authenticator app (1Password, Authy, Google Authenticator, …), then enter the 6-digit code it shows.</p>
          <div className="qr" dangerouslySetInnerHTML={{ __html: enrol.qrSvg }} /><p className="small muted">Can't scan? Enter this key: <code className="token">{enrol.secret}</code></p>
          <label>Code<input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required /></label>
          <div className="row"><Button variant="primary" type="submit">Turn on</Button><Button type="button" onClick={() => setEnrol(null)}>Cancel</Button></div>
        </form>
      ) : <Button onClick={begin}>Set up an authenticator app</Button>}

      <h3>Passkeys</h3>
      {passkeys && !passkeys.available && <p className="muted small" data-testid="passkey-note">Passkeys are not available here: {passkeys.reason ?? "this browser or address does not support them."}</p>}
      <ul className="list">{sec?.passkeys.map((k) => <li key={k.id}><b>{k.name}</b><span className="muted">added {when(k.created)} · last used {when(k.lastUsed)}</span>
        <Button onClick={async () => { const n = await promptDialog({ message: "Name this passkey", defaultValue: k.name, confirmLabel: "Rename" }); if (n?.trim()) void run(() => api.patch(`/api/auth/passkeys/${k.id}`, { name: n.trim() })); }}>Rename</Button>
        <Button variant="danger" onClick={async () => { if (await confirmDialog({ message: `Remove “${k.name}”?`, confirmLabel: "Remove", danger: true })) run(() => api.del(`/api/auth/passkeys/${k.id}`), "Passkey removed."); }}>Remove</Button></li>)}
        {sec && !sec.passkeys.length && <EmptyState as="li">No passkeys yet.</EmptyState>}</ul>
      {passkeys?.available && <form className="row" onSubmit={(e) => { e.preventDefault(); void run(async () => { await addPasskey(pkName.trim() || "Passkey"); setPkName(""); }, "Passkey added."); }}>
        <input placeholder="Name (for example Laptop)" value={pkName} onChange={(e) => setPkName(e.target.value)} aria-label="Passkey name" /><Button type="submit">Add a passkey</Button></form>}

      <h3>Where you are signed in</h3>
      <ul className="list">{sec?.sessions.map((s) => <li key={s.id}><b>{device(s.ua)}</b>{s.current && <span className="live">this device</span>}<span className="muted">{s.method} · started {when(s.created)} · active {when(s.lastSeen)}</span>
        {!s.current && <Button onClick={() => run(() => api.del(`/api/auth/sessions/${s.id}`))}>Sign out</Button>}</li>)}</ul>
      {sec && sec.sessions.length > 1 && <Button onClick={() => run(() => api.post("/api/auth/sessions/revoke-others"), "Signed out everywhere else.")}>Sign out everywhere else</Button>}

      <h3>API tokens</h3><p className="muted small">A token acts as you, never more. “Read only” tokens can look but not change anything.</p>
      {newTok && <Banner tone="warn" role="alert"><b>Copy your new token now</b><code className="token">{newTok}</code><Button onClick={() => setNewTok(null)}>Done</Button></Banner>}
      <ul className="list">{tokens.map((t) => <li key={t.id}><b>{t.name}</b><span className="muted">{t.scope === "read" ? "read only" : "full"} · last used {when(t.lastUsed)}{t.expires ? ` · expires ${when(t.expires)}` : ""}</span>
        <Button variant="danger" onClick={async () => { if (await confirmDialog({ message: `Revoke “${t.name}”? Anything using it stops working.`, confirmLabel: "Revoke", danger: true })) run(() => api.del(`/api/tokens/${t.id}`)); }}>Revoke</Button></li>)}
        {!tokens.length && <li className="muted">No tokens.</li>}</ul>
      <form className="row wrap" onSubmit={(e) => { e.preventDefault(); void run(async () => { const r = await api.post<{ token: string }>("/api/tokens", { name: tk.name, scope: tk.scope, ...(tk.days ? { expiresDays: Number(tk.days) } : {}) }); setNewTok(r.token); setTk({ name: "", scope: "full", days: "" }); }); }}>
        <input placeholder="Token name" value={tk.name} onChange={(e) => setTk({ ...tk, name: e.target.value })} required aria-label="Token name" />
        <select value={tk.scope} onChange={(e) => setTk({ ...tk, scope: e.target.value })} aria-label="Token access"><option value="full">Full access</option><option value="read">Read only</option></select>
        <input type="number" min={1} max={3650} placeholder="Expires in (days)" value={tk.days} onChange={(e) => setTk({ ...tk, days: e.target.value })} aria-label="Expires in days" /><Button type="submit">Create token</Button></form>

      <h3>Recent activity</h3>
      <ul className="list small">{act.map((a) => <li key={a.id}><span>{a.action}{a.outcome !== "ok" ? ` (${a.outcome})` : ""}</span><span className="muted">{when(a.ts)}</span></li>)}</ul>
    </section>
  );
}
