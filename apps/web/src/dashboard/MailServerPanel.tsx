import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { Button } from "../ui/index.ts";

type Smtp = { host: string; port: number; security: "tls" | "starttls" | "none"; user: string; from: string; hasPassword: boolean };
type SiteMail = { mode: "inherit" | "own" | "off"; settings: Smtp | null; installWideConfigured: boolean };
const BLANK = { host: "", port: "587", security: "starttls" as Smtp["security"], user: "", from: "", password: "" };
const MODES: [SiteMail["mode"], string][] = [["inherit", "Use the install-wide mail server"], ["own", "Use this site's own mail server"], ["off", "Send no notification email for this site"]];

/** The mail server notification email goes through: the install-wide one (owners and admins) or one site's own (that site's managers). */
export function MailServerPanel({ admin, sites, onChanged }: { admin: boolean; sites: { id: string; name: string }[]; onChanged: () => void }) {
  const [scope, setScope] = useState(admin ? "" : sites[0]?.id ?? "");
  const [smtp, setSmtp] = useState<Smtp | null>(null); const [site, setSite] = useState<SiteMail | null>(null); const [f, setF] = useState(BLANK); const [testTo, setTestTo] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState("");
  const base = scope ? `/api/sites/${scope}/smtp` : "/api/settings/smtp";
  const fill = (s: Smtp | null) => setF(s ? { ...BLANK, host: s.host, port: String(s.port), security: s.security, user: s.user, from: s.from } : BLANK);
  useEffect(() => {
    setMsg(null); setSmtp(null); setSite(null); setF(BLANK);
    if (scope) api.get<SiteMail>(base).then((s) => { setSite(s); fill(s.settings); }).catch((e) => setMsg({ ok: false, text: e.message }));
    else api.get<Smtp | null>(base).then((s) => { setSmtp(s); fill(s); }).catch((e) => setMsg({ ok: false, text: e.message }));
  }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (name: string, fn: () => Promise<string | void>) => { setBusy(name); setMsg(null); try { const ok = await fn(); if (ok) setMsg({ ok: true, text: ok }); onChanged(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(""); } };
  const mode = scope ? site?.mode : smtp ? "own" : "inherit";
  const saved = scope ? site?.settings ?? null : smtp;
  const body = () => ({ host: f.host, port: Number(f.port), security: f.security, user: f.user, from: f.from, ...(f.password ? { password: f.password } : {}) });
  const save = () => run("save", async () => { if (scope) { const s = await api.put<SiteMail>(base, { mode: "own", ...body() }); setSite(s); fill(s.settings); } else { const s = await api.put<Smtp>(base, body()); setSmtp(s); fill(s); } setF((x) => ({ ...x, password: "" })); return "Mail server saved. Send a test message to check it."; });
  const choose = (m: SiteMail["mode"]) => run("mode", async () => {
    if (m === "inherit") { await api.del(base); setSite({ mode: "inherit", settings: null, installWideConfigured: site?.installWideConfigured ?? false }); setF(BLANK); return "This site now uses the install-wide mail server."; }
    if (m === "off") { setSite(await api.put<SiteMail>(base, { mode: "off" })); return "Notification email is switched off for this site."; }
    setSite((x) => (x ? { ...x, mode: "own" } : x));
  });
  const remove = () => run("save", async () => { await api.del(base); if (scope) setSite({ mode: "inherit", settings: null, installWideConfigured: site?.installWideConfigured ?? false }); else setSmtp(null); setF(BLANK); return "Mail server removed."; });
  const showForm = scope ? mode === "own" : true;
  return (
    <section aria-labelledby="notif-mail"><form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h3 id="notif-mail">Mail server {saved && mode === "own" ? <span className="okmsg small">● saved</span> : <span className="muted small">{mode === "off" ? "off" : scope ? "inherited" : "not set"}</span>}</h3>
      <p className="muted small">The SMTP server Vestment sends notification email through. The password is encrypted on this server and never shown again. A site can use its own server, so its digests come from its own address; otherwise it uses the install-wide one.</p>
      {(admin ? true : sites.length > 1) && <label>Server for<select aria-label="Server for" value={scope} disabled={!!busy} onChange={(e) => setScope(e.target.value)}>
        {admin && <option value="">All sites (install-wide default)</option>}{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      {!admin && sites.length === 1 && <p className="small"><strong>{sites[0].name}</strong></p>}
      {scope && site && <>
        <label>Mail for this site<select aria-label="Mail for this site" value={site.mode} disabled={!!busy} onChange={(e) => void choose(e.target.value as SiteMail["mode"])}>{MODES.map(([m, l]) => <option key={m} value={m}>{l}</option>)}</select></label>
        {site.mode === "inherit" && <p className="muted small">{site.installWideConfigured ? "Digests for this site go through the install-wide mail server." : "There is no install-wide mail server either, so no digest can be sent for this site yet."}</p>}
        {site.mode === "off" && <p className="muted small">No digest or test email is sent for this site, even though an install-wide server may exist.</p>}
      </>}
      {showForm && (scope ? !!site : true) && <>
        <div className="notif-fields">
          <label className="span2">Host<input value={f.host} autoComplete="off" placeholder="smtp.example.com" onChange={(e) => setF({ ...f, host: e.target.value })} /></label>
          <label>Port<input inputMode="numeric" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} /></label>
          <label>Security<select aria-label="Security" value={f.security} onChange={(e) => setF({ ...f, security: e.target.value as Smtp["security"] })}><option value="starttls">STARTTLS (587)</option><option value="tls">TLS (465)</option><option value="none">None (local relay)</option></select></label>
          <label className="span2">User name<input value={f.user} autoComplete="off" onChange={(e) => setF({ ...f, user: e.target.value })} /></label>
          <label className="span2"><span>Password {saved?.hasPassword && <span className="okmsg small">● saved</span>}</span><input type="password" autoComplete="new-password" value={f.password} placeholder={saved?.hasPassword ? "Saved — type to replace" : ""} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
          <label className="span2">Send from<input type="email" value={f.from} placeholder="vestment@example.com" onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        </div>
        <div className="row"><Button variant="primary" type="submit" disabled={!!busy || !f.host.trim() || !f.from.trim()}>{busy === "save" ? "Saving…" : "Save mail server"}</Button>
          {saved && <Button variant="danger" type="button" disabled={!!busy} onClick={() => void remove()}>Remove</Button>}</div>
      </>}
      {mode !== "off" && (scope ? !!site : !!smtp) && (saved || (scope && mode === "inherit" && site?.installWideConfigured)) && <div className="row"><input className="grow" type="email" aria-label="Send a test message to" value={testTo} placeholder="Send a test message to…" onChange={(e) => setTestTo(e.target.value)} />
        <Button type="button" disabled={!!busy || !testTo.trim()} onClick={() => void run("test", async () => { await api.post(`${base}/test`, { to: testTo.trim() }); return `Test message accepted by the mail server for ${testTo.trim()}.`; })}>{busy === "test" ? "Sending…" : "Send test"}</Button></div>}
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
    </form></section>
  );
}
