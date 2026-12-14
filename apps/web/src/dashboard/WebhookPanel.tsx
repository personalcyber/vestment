import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { Button } from "../ui/index.ts";

type HookState = { configured: boolean; hint: string | null };
export type WebhookProvider = "slack" | "mattermost";
const COPY: Record<WebhookProvider, { name: string; help: string; placeholder: string }> = {
  slack: { name: "Slack", help: "Post a site's form digests to a Slack channel through an incoming webhook (create one in Slack under Apps, then Incoming Webhooks).", placeholder: "https://hooks.slack.com/services/…" },
  mattermost: { name: "Mattermost", help: "Post a site's form digests to a Mattermost channel through an incoming webhook (create one in Mattermost under Integrations, then Incoming Webhooks). Webhooks on a private network are refused unless the server sets VESTMENT_MATTERMOST_ALLOW_PRIVATE=1.", placeholder: "https://chat.example.com/hooks/…" },
};

/** The incoming webhook (Slack or Mattermost) a site's form digests are posted to (that site's managers, owners and admins). The URL is a secret: it is sent once and never shown again. */
export function WebhookPanel({ provider, sites, onChanged }: { provider: WebhookProvider; sites: { id: string; name: string }[]; onChanged: () => void }) {
  const { name: pn, help, placeholder } = COPY[provider];
  const [scope, setScope] = useState(sites[0]?.id ?? "");
  const [st, setSt] = useState<HookState | null>(null); const [url, setUrl] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState("");
  const base = `/api/sites/${scope}/${provider}`;
  useEffect(() => { setMsg(null); setSt(null); setUrl(""); if (scope) api.get<HookState>(base).then(setSt).catch((e) => setMsg({ ok: false, text: e.message })); }, [scope, provider]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (name: string, fn: () => Promise<string | void>) => { setBusy(name); setMsg(null); try { const ok = await fn(); if (ok) setMsg({ ok: true, text: ok }); onChanged(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(""); } };
  if (!sites.length) return null;
  return (
    <section aria-labelledby={`notif-${provider}`}><form onSubmit={(e) => { e.preventDefault(); void run("save", async () => { setSt(await api.put<HookState>(base, { webhookUrl: url.trim() })); setUrl(""); return `${pn} webhook saved. Send a test message to check it.`; }); }}>
      <h3 id={`notif-${provider}`}>{pn} {st?.configured ? <span className="okmsg small">● saved</span> : <span className="muted small">not set</span>}</h3>
      <p className="muted small">{help} Everyone in that channel can read the digests, so keep the digest detail low. The URL is encrypted on this server and never shown again.</p>
      {sites.length > 1 ? <label>{pn} for<select aria-label={`${pn} for`} value={scope} disabled={!!busy} onChange={(e) => setScope(e.target.value)}>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label> : <p className="small"><strong>{sites[0].name}</strong></p>}
      <label>Webhook URL <input type="password" autoComplete="off" value={url} placeholder={st?.configured ? `Saved (ends ${st.hint}) — paste to replace` : placeholder} onChange={(e) => setUrl(e.target.value)} /></label>
      <div className="row"><Button variant="primary" type="submit" disabled={!!busy || !url.trim()}>{busy === "save" ? "Saving…" : `Save ${pn} webhook`}</Button>
        {st?.configured && <Button type="button" disabled={!!busy} onClick={() => void run("test", async () => { await api.post(`${base}/test`, {}); return `Test message posted to ${pn}.`; })}>{busy === "test" ? "Sending…" : "Send test"}</Button>}
        {st?.configured && <Button variant="danger" type="button" disabled={!!busy} onClick={() => void run("remove", async () => { await api.del(base); setSt({ configured: false, hint: null }); return `${pn} webhook removed.`; })}>Remove</Button>}</div>
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
    </form></section>
  );
}
