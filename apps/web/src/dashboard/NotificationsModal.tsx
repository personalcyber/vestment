import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { Modal, Button } from "../ui/index.ts";

type Sub = { enabled: boolean; everyHours: number; recipient: string; siteIds: string[] | null; formIds: string[] | null; detail: "counts" | "preview" | "full"; lastSent: number | null; nextDue: number | null; lastError: string | null; fails: number };
type Form = { formId: string; title: string; type: string; siteId: string | null; siteName: string };
type State = { subscription: Sub; forms: Form[]; mailReady: boolean; editorUrl: string | null };
type Smtp = { host: string; port: number; security: "tls" | "starttls" | "none"; user: string; from: string; hasPassword: boolean };
const EVERY: [number, string][] = [[1, "Every hour"], [24, "Every day"], [168, "Every week"]];
const DETAIL: [Sub["detail"], string][] = [["counts", "Counts only (no visitor details in the email)"], ["preview", "Counts and a short preview of the first few entries"], ["full", "Every field of each entry (up to 50 per email)"]];

/** Email digests of new form submissions: the mail server (owners and admins) and the signed-in person's own digest. */
export function NotificationsModal({ canConfigureMail, onClose }: { canConfigureMail: boolean; onClose: () => void }) {
  const [st, setSt] = useState<State | null>(null); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState("");
  const [smtp, setSmtp] = useState<Smtp | null>(null); const [f, setF] = useState({ host: "", port: "587", security: "starttls" as Smtp["security"], user: "", from: "", password: "" }); const [testTo, setTestTo] = useState("");
  const load = () => api.get<State>("/api/digest").then(setSt).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (canConfigureMail) api.get<Smtp | null>("/api/settings/smtp").then((s) => { setSmtp(s); if (s) setF((x) => ({ ...x, host: s.host, port: String(s.port), security: s.security, user: s.user, from: s.from })); }).catch(() => {}); }, [canConfigureMail]);
  const run = async (name: string, fn: () => Promise<string | void>) => { setBusy(name); setMsg(null); try { const ok = await fn(); if (ok) setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); await load(); } finally { setBusy(""); } };
  const saveSub = (patch: Partial<Sub>, ok?: string) => run("sub", async () => { const s = await api.put<Sub>("/api/digest", patch); setSt((x) => (x ? { ...x, subscription: s } : x)); return ok; });
  const saveSmtp = () => run("smtp", async () => { const body = { host: f.host, port: Number(f.port), security: f.security, user: f.user, from: f.from, ...(f.password ? { password: f.password } : {}) }; setSmtp(await api.put<Smtp>("/api/settings/smtp", body)); setF((x) => ({ ...x, password: "" })); await load(); return "Mail server saved. Send a test message to check it."; });
  if (!st) return <Modal label="Notifications" onClose={onClose}><h2>Notifications</h2>{msg ? <p className="error" role="status">{msg.text}</p> : <p className="muted">Loading…</p>}</Modal>;
  const s = st.subscription; const sites = [...new Map(st.forms.filter((x) => x.siteId).map((x) => [x.siteId!, x.siteName])).entries()];
  const chosen = (id: string) => !s.formIds || s.formIds.includes(id);
  const toggleForm = (id: string) => { const all = st.forms.map((x) => x.formId); const cur = s.formIds ?? all; const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]; void saveSub({ formIds: next.length === all.length ? null : next }); };
  return (
    <Modal label="Notifications" size="auto" className={`notif${canConfigureMail ? "" : " solo"}`} onClose={onClose}>
      <h2>Notifications</h2>
      <div className="notif-cols">
      <section aria-labelledby="notif-digest">
      <h3 id="notif-digest">Form submission digest</h3>
      <p className="muted small">Get an email summary of new contact, waitlist and RSVP submissions, so you don't have to log in to find out. Nothing is sent when nothing is new. Email is not an encrypted channel: submissions can contain visitors' personal details, so the default shows only a short preview.</p>
      {!st.mailReady && <p className="error" role="status">{canConfigureMail ? "Set up the mail server below first." : "An owner or admin needs to set up the mail server before digests can be sent."}</p>}
      <label className="check"><input type="checkbox" checked={s.enabled} disabled={!!busy || (!s.enabled && !st.mailReady)} onChange={(e) => void saveSub({ enabled: e.target.checked, })} /> Email me a digest of new submissions</label>
      <form onSubmit={(e) => { e.preventDefault(); void saveSub({ recipient: s.recipient }, "Saved."); }}>
        <label>Send it to<input type="email" autoComplete="email" value={s.recipient} placeholder="you@example.com" onChange={(e) => setSt({ ...st, subscription: { ...s, recipient: e.target.value } })} onBlur={() => { if (s.enabled || s.recipient) void saveSub({ recipient: s.recipient }); }} /></label>
        <label>How often<select aria-label="How often" value={s.everyHours} disabled={!!busy} onChange={(e) => void saveSub({ everyHours: Number(e.target.value) })}>{EVERY.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
        <label>What it shows<select aria-label="What it shows" value={s.detail} disabled={!!busy} onChange={(e) => void saveSub({ detail: e.target.value as Sub["detail"] })}>{DETAIL.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
        <fieldset><legend>Which forms</legend>
          {st.forms.length === 0 ? <p className="muted small">There are no forms on sites you can read submissions for yet.</p> : sites.concat(st.forms.some((x) => !x.siteId) ? [["", "Not linked to a site"]] : []).map(([sid, name]) => (
            <div key={sid || "none"}><strong className="small">{name}</strong>
              {st.forms.filter((x) => (x.siteId ?? "") === sid).map((x) => <label key={x.formId} className="check"><input type="checkbox" checked={chosen(x.formId)} disabled={!!busy} onChange={() => toggleForm(x.formId)} /> {x.title || x.type} <span className="muted small">({x.type})</span></label>)}</div>))}
        </fieldset>
      </form>
      <p className="muted small">{s.lastSent ? `Last digest sent ${new Date(s.lastSent).toLocaleString()}. ` : "No digest sent yet. "}{s.enabled && s.nextDue ? `Next check ${new Date(s.nextDue).toLocaleString()}.` : ""}</p>
      {s.lastError && <p className="error" role="alert">The last attempt failed: {s.lastError}. It will try again automatically with the same entries.</p>}
      <div className="row"><Button type="button" disabled={!s.enabled || !!busy} onClick={() => void run("send", async () => { const r = await api.post<{ result: string; subscription: Sub }>("/api/digest/send-now", {}); setSt((x) => (x ? { ...x, subscription: r.subscription } : x)); if (r.result === "failed") throw new Error(r.subscription.lastError ?? "The mail server refused the message"); return r.result === "sent" ? "Digest sent." : "Nothing new to send."; })}>{busy === "send" ? "Sending…" : "Send now"}</Button></div>
      </section>

      {canConfigureMail && <section aria-labelledby="notif-mail"><form onSubmit={(e) => { e.preventDefault(); void saveSmtp(); }}>
        <h3 id="notif-mail">Mail server {smtp ? <span className="okmsg small">● saved</span> : <span className="muted small">not set</span>}</h3>
        <p className="muted small">The SMTP server Vestment sends notification email through. The password is encrypted on this server and never shown again.</p>
        <div className="notif-fields">
        <label className="span2">Host<input value={f.host} autoComplete="off" placeholder="smtp.example.com" onChange={(e) => setF({ ...f, host: e.target.value })} /></label>
        <label>Port<input inputMode="numeric" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} /></label>
          <label>Security<select aria-label="Security" value={f.security} onChange={(e) => setF({ ...f, security: e.target.value as Smtp["security"] })}><option value="starttls">STARTTLS (587)</option><option value="tls">TLS (465)</option><option value="none">None (local relay)</option></select></label>
        <label className="span2">User name<input value={f.user} autoComplete="off" onChange={(e) => setF({ ...f, user: e.target.value })} /></label>
        <label className="span2"><span>Password {smtp?.hasPassword && <span className="okmsg small">● saved</span>}</span><input type="password" autoComplete="new-password" value={f.password} placeholder={smtp?.hasPassword ? "Saved — type to replace" : ""} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        <label className="span2">Send from<input type="email" value={f.from} placeholder="vestment@example.com" onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        </div>
        <div className="row"><Button variant="primary" type="submit" disabled={!!busy || !f.host.trim() || !f.from.trim()}>{busy === "smtp" ? "Saving…" : "Save mail server"}</Button>
          {smtp && <Button variant="danger" type="button" disabled={!!busy} onClick={() => void run("smtp", async () => { await api.del("/api/settings/smtp"); setSmtp(null); setF({ host: "", port: "587", security: "starttls", user: "", from: "", password: "" }); await load(); return "Mail server removed."; })}>Remove</Button>}</div>
        {smtp && <div className="row"><input className="grow" type="email" aria-label="Send a test message to" value={testTo} placeholder="Send a test message to…" onChange={(e) => setTestTo(e.target.value)} />
          <Button type="button" disabled={!!busy || !testTo.trim()} onClick={() => void run("test", async () => { await api.post("/api/settings/smtp/test", { to: testTo.trim() }); return `Test message accepted by the mail server for ${testTo.trim()}.`; })}>{busy === "test" ? "Sending…" : "Send test"}</Button></div>}
      </form></section>}
      </div>
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
      <div className="row"><Button type="button" onClick={onClose}>Close</Button></div>
    </Modal>
  );
}
