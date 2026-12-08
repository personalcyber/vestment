import { useState, useEffect } from "react";
import { api } from "../api.ts";
import { Modal, Button } from "../ui/index.ts";

type Integ = { unsplash: boolean; pexels: boolean; logodevPublishable: boolean; logodevSecret: boolean };
const INTEG_FIELDS: { key: keyof Integ; label: string; test?: string; help: string }[] = [
  { key: "unsplash", label: "Unsplash access key", test: "unsplash", help: "From unsplash.com/developers → your app → Access Key." },
  { key: "pexels", label: "Pexels API key", test: "pexels", help: "From pexels.com/api." },
  { key: "logodevPublishable", label: "Logo.dev publishable key", help: "Starts with pk_. Shows logos, including for a pasted website address." },
  { key: "logodevSecret", label: "Logo.dev secret key", test: "logodev", help: "Starts with sk_. Needed to search by company name." },
];
type Research = { url: string; hasKey: boolean };
export function IntegrationsModal({ onClose }: { onClose: () => void }) {
  const [st, setSt] = useState<Integ | null>(null); const [vals, setVals] = useState<Record<string, string>>({}); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState("");
  useEffect(() => { api.get<Integ>("/api/integrations").then(setSt).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  const save = async (patch: Record<string, string | null>, ok: string) => { setBusy("save"); setMsg(null); try { setSt(await api.put<Integ>("/api/integrations", patch)); setVals({}); setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(""); };
  const [rs, setRs] = useState<Research | null>(null); const [rsUrl, setRsUrl] = useState(""); const [rsKey, setRsKey] = useState("");
  useEffect(() => { api.get<Research>("/api/research").then((r) => { setRs(r); setRsUrl(r.url); }).catch(() => {}); }, []);
  const saveRs = async (patch: Record<string, string | null>, ok: string) => { setBusy("research"); setMsg(null); try { const r = await api.put<Research>("/api/research", patch); setRs(r); setRsUrl(r.url); setRsKey(""); setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(""); };
  const testRs = async () => { setBusy("research-test"); setMsg(null); try { await api.post("/api/research/test"); setMsg({ ok: true, text: "The Firecrawl server answered a search." }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(""); };
  const entered = Object.fromEntries(Object.entries(vals).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
  const test = async (name: string) => { setBusy(name); setMsg(null); try { await api.post(`/api/integrations/${name}/test`); setMsg({ ok: true, text: `${name === "logodev" ? "Logo.dev" : name[0].toUpperCase() + name.slice(1)} key works.` }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(""); };
  return (
    <Modal label="Integrations" onClose={onClose}>
      <h2>Integrations</h2>
      <p className="muted small">API keys for the image library. They are encrypted on this server and never shown again. Without them, you can still upload your own pictures and use your Ghost site's images.</p>
      {st && <form onSubmit={(e) => { e.preventDefault(); if (Object.keys(entered).length) void save(entered, "Saved."); }}>
        {INTEG_FIELDS.map((f) => (
          <label key={f.key}>{f.label} {st[f.key] ? <span className="okmsg small">● saved</span> : <span className="muted small">not set</span>}
            <span className="row"><input type="password" autoComplete="off" value={vals[f.key] ?? ""} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} placeholder={st[f.key] ? "Saved — type to replace" : "Paste key"} />
              {f.test && <Button type="button" disabled={!st[f.key] || !!busy} onClick={() => test(f.test!)}>{busy === f.test ? "…" : "Test"}</Button>}
              {st[f.key] && <Button variant="danger" type="button" disabled={!!busy} onClick={() => save({ [f.key]: null }, "Removed.")}>Remove</Button>}</span>
            <span className="muted small">{f.help}</span></label>))}
        <div className="row"><Button variant="primary" type="submit" disabled={!Object.keys(entered).length || !!busy}>Save keys</Button><Button type="button" onClick={onClose}>Close</Button></div>
      </form>}
      {rs && <form onSubmit={(e) => { e.preventDefault(); void saveRs({ url: rsUrl, ...(rsKey.trim() ? { key: rsKey.trim() } : {}) }, "Saved."); }}>
        <h3>Web research (Firecrawl)</h3>
        <p className="muted small">Lets the post creator look things up on the web through your own Firecrawl server. Vestment never fetches web pages itself. The server needs a search backend (SearXNG) for search to work.</p>
        <label>Server address {rs.url ? <span className="okmsg small">● saved</span> : <span className="muted small">not set</span>}
          <span className="row"><input type="url" autoComplete="off" value={rsUrl} onChange={(e) => setRsUrl(e.target.value)} placeholder="http://firecrawl:3002" />
            <Button type="button" disabled={!rs.url || !!busy} onClick={() => void testRs()}>{busy === "research-test" ? "…" : "Test"}</Button>
            {rs.url && <Button variant="danger" type="button" disabled={!!busy} onClick={() => void saveRs({ url: null }, "Removed.")}>Remove</Button>}</span></label>
        <label>API key (only if your server asks for one) {rs.hasKey ? <span className="okmsg small">● saved</span> : <span className="muted small">not set</span>}
          <input type="password" autoComplete="off" value={rsKey} onChange={(e) => setRsKey(e.target.value)} placeholder={rs.hasKey ? "Saved — type to replace" : "Optional"} /></label>
        <div className="row"><Button variant="primary" type="submit" disabled={!!busy || !rsUrl.trim() || (rsUrl === rs.url && !rsKey.trim())}>Save</Button></div>
      </form>}
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
    </Modal>
  );
}
