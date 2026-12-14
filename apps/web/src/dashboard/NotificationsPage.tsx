import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { Button } from "../ui/index.ts";
import { MailServerPanel } from "./MailServerPanel.tsx";
import { WebhookPanel } from "./WebhookPanel.tsx";

type Sub = { enabled: boolean; everyHours: number; recipient: string; siteIds: string[] | null; formIds: string[] | null; detail: "counts" | "preview" | "full"; channel: "email" | "slack" | "mattermost" | "both" | "all"; lastSent: number | null; nextDue: number | null; lastError: string | null; fails: number };
type Form = { formId: string; title: string; type: string; siteId: string | null; siteName: string; slack?: boolean; mattermost?: boolean };
type State = { subscription: Sub; forms: Form[]; mailReady: boolean; slackReady: boolean; mattermostReady: boolean; editorUrl: string | null };
type Smtp = { host: string; port: number; security: "tls" | "starttls" | "none"; user: string; from: string; hasPassword: boolean };
const EVERY: [number, string][] = [[1, "Every hour"], [24, "Every day"], [168, "Every week"]];
const CHANNEL: [Sub["channel"], string][] = [["email", "Email"], ["slack", "Slack (each site's channel)"], ["mattermost", "Mattermost (each site's channel)"], ["both", "Email and Slack"], ["all", "Email, Slack and Mattermost"]];
const usesEmail = (c: Sub["channel"]) => c === "email" || c === "both" || c === "all";
const usesSlack = (c: Sub["channel"]) => c === "slack" || c === "both" || c === "all";
const usesMattermost = (c: Sub["channel"]) => c === "mattermost" || c === "all";
const DETAIL: [Sub["detail"], string][] = [["counts", "Counts only (no visitor details in the email)"], ["preview", "Counts and a short preview of the first few entries"], ["full", "Every field of each entry (up to 50 per email)"]];

/** Digests of new form submissions (email, Slack, Mattermost or several): the signed-in person's own digest, and the mail server (install-wide for owners and admins, a site's own for its managers). */
export function NotificationsPage({ admin, manageSites }: { admin: boolean; manageSites: { id: string; name: string }[] }) {
  const canConfigureMail = admin || manageSites.length > 0;
  const [st, setSt] = useState<State | null>(null); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState("");
  const load = () => api.get<State>("/api/digest").then(setSt).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { void load(); }, []);
  const run = async (name: string, fn: () => Promise<string | void>) => { setBusy(name); setMsg(null); try { const ok = await fn(); if (ok) setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); await load(); } finally { setBusy(""); } };
  const saveSub = (patch: Partial<Sub>, ok?: string) => run("sub", async () => { const s = await api.put<Sub>("/api/digest", patch); setSt((x) => (x ? { ...x, subscription: s } : x)); return ok; });
  if (!st) return <section className="wspage" aria-labelledby="notif-h"><h2 id="notif-h">Notifications</h2>{msg ? <p className="error" role="status">{msg.text}</p> : <p className="muted">Loading…</p>}</section>;
  const s = st.subscription; const sites = [...new Map(st.forms.filter((x) => x.siteId).map((x) => [x.siteId!, x.siteName])).entries()];
  const chosen = (id: string) => !s.formIds || s.formIds.includes(id);
  const toggleForm = (id: string) => { const all = st.forms.map((x) => x.formId); const cur = s.formIds ?? all; const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]; void saveSub({ formIds: next.length === all.length ? null : next }); };
  return (
    <section className={`wspage notif${canConfigureMail ? "" : " solo"}`} aria-labelledby="notif-h">
      <h2 id="notif-h">Notifications</h2>
      <div className="notif-cols">
      <section aria-labelledby="notif-digest">
      <h3 id="notif-digest">Form submission digest</h3>
      <p className="muted small">Get a summary of new contact, waitlist and RSVP submissions, so you don't have to log in to find out. Nothing is sent when nothing is new. Email is not an encrypted channel, and a Slack or Mattermost channel can be read by everyone in it: submissions can contain visitors' personal details, so the default shows only a short preview.</p>
      {usesEmail(s.channel) && !st.mailReady && <p className="error" role="status">{canConfigureMail ? "Set up the mail server below first." : "An owner or admin needs to set up the mail server before digests can be sent."}</p>}
      {usesSlack(s.channel) && !st.slackReady && <p className="error" role="status">{canConfigureMail ? "Add a Slack webhook for a site below first." : "A site manager needs to add a Slack webhook before digests can be posted to Slack."}</p>}
      {usesMattermost(s.channel) && !st.mattermostReady && <p className="error" role="status">{canConfigureMail ? "Add a Mattermost webhook for a site below first." : "A site manager needs to add a Mattermost webhook before digests can be posted to Mattermost."}</p>}
      <label className="check"><input type="checkbox" checked={s.enabled} disabled={!!busy || (!s.enabled && ((usesEmail(s.channel) && !st.mailReady) || (usesSlack(s.channel) && !st.slackReady) || (usesMattermost(s.channel) && !st.mattermostReady)))} onChange={(e) => void saveSub({ enabled: e.target.checked, })} /> Send me a digest of new submissions</label>
      <form onSubmit={(e) => { e.preventDefault(); void saveSub({ recipient: s.recipient }, "Saved."); }}>
        <label>Send it by<select aria-label="Send it by" value={s.channel} disabled={!!busy} onChange={(e) => void saveSub({ channel: e.target.value as Sub["channel"] })}>{CHANNEL.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
        {usesEmail(s.channel) && <label>Send it to<input type="email" autoComplete="email" value={s.recipient} placeholder="you@example.com" onChange={(e) => setSt({ ...st, subscription: { ...s, recipient: e.target.value } })} onBlur={() => { if (s.enabled || s.recipient) void saveSub({ recipient: s.recipient }); }} /></label>}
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

      {canConfigureMail && <div><MailServerPanel admin={admin} sites={manageSites} onChanged={() => void load()} /><WebhookPanel provider="slack" sites={manageSites} onChanged={() => void load()} /><WebhookPanel provider="mattermost" sites={manageSites} onChanged={() => void load()} /></div>}
      </div>
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
    </section>
  );
}
