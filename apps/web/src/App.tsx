import { useCallback, useEffect, useState } from "react";
import { api, type Site } from "./api.ts";
import { Editor } from "./Editor.tsx";

type Theme = { id: string; siteId: string | null; name: string; updated: number; favorite: boolean; lastDeploy: { status: string; at: number } | null; liveOn: { id: string; name: string }[] };
type Template = { id: string; name: string; description: string; tags: string[] };
export const useToast = () => {
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(null), 6000); return () => clearTimeout(t); } }, [msg]);
  return { msg, ok: (text: string) => setMsg({ text }), err: (e: unknown) => setMsg({ text: (e as Error).message, err: true }) };
};

export function App() {
  const [state, setState] = useState<"loading" | "setup" | "login" | "in">("loading");
  // The open theme lives in the URL hash so reload and back/forward work.
  const fromHash = () => /^#\/theme\/([\w-]+)$/.exec(location.hash)?.[1] ?? null;
  const [openTheme, setOpenThemeState] = useState<string | null>(fromHash);
  const setOpenTheme = (id: string | null) => { location.hash = id ? `/theme/${id}` : ""; setOpenThemeState(id); };
  useEffect(() => { const h = () => setOpenThemeState(fromHash()); addEventListener("hashchange", h); return () => removeEventListener("hashchange", h); }, []);

  const check = useCallback(async () => {
    try {
      const s = await api.get<{ setupRequired: boolean }>("/api/auth/status");
      if (s.setupRequired) return setState("setup");
      await api.get("/api/auth/me"); setState("in");
    } catch { setState("login"); }
  }, []);
  useEffect(() => { void check(); }, [check]);

  if (state === "loading") return <div className="center">Loading…</div>;
  if (state === "setup" || state === "login") return <Auth mode={state} onDone={check} />;
  if (openTheme) return <Editor themeId={openTheme} onBack={() => setOpenTheme(null)} />;
  return <Dashboard onOpen={setOpenTheme} onLogout={async () => { await api.post("/api/auth/logout"); setState("login"); }} />;
}

function Auth({ mode, onDone }: { mode: "setup" | "login"; onDone: () => void }) {
  const [username, setU] = useState(""); const [password, setP] = useState("");
  const [error, setError] = useState(""); const [token, setToken] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    try {
      const r = await api.post<{ apiToken?: string }>(`/api/auth/${mode}`, { username, password });
      if (r.apiToken) setToken(r.apiToken); else onDone();
    } catch (err) { setError((err as Error).message); }
  };
  if (token) return (
    <div className="center"><div className="card narrow">
      <h2>Save your API token</h2>
      <p>This token lets scripts and AI assistants call the API and MCP server. It is shown <b>once</b>; you can rotate it later.</p>
      <code className="token">{token}</code>
      <button className="primary" onClick={onDone}>I've saved it — continue</button>
    </div></div>
  );
  return (
    <div className="center"><form className="card narrow" onSubmit={submit}>
      <h1>Ghost-Editor</h1>
      <p className="muted">{mode === "setup" ? "Create the owner account (username + password, min 10 characters)." : "Sign in"}</p>
      <label>Username<input value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" required minLength={3} /></label>
      <label>Password<input type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete={mode === "setup" ? "new-password" : "current-password"} required minLength={mode === "setup" ? 10 : 1} /></label>
      {error && <p className="error">{error}</p>}
      <button className="primary">{mode === "setup" ? "Create account" : "Sign in"}</button>
    </form></div>
  );
}

function Dashboard({ onOpen, onLogout }: { onOpen: (id: string) => void; onLogout: () => void }) {
  const [themes, setThemes] = useState<Theme[]>([]); const [sites, setSites] = useState<Site[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]); const [gallery, setGallery] = useState(false); const [aiOpen, setAiOpen] = useState(false);
  const [q, setQ] = useState(""); const [sort, setSort] = useState<"updated" | "name">("updated");
  const [site, setSite] = useState({ name: "", ghostUrl: "", adminKey: "", staffToken: "" });
  const toast = useToast();
  const load = useCallback(async () => { setThemes(await api.get("/api/themes")); setSites(await api.get("/api/sites")); setTemplates(await api.get("/api/templates")); }, []);
  useEffect(() => { void load(); }, [load]);

  const createTheme = async (name: string, siteId: string, template: string) => { try { const t = await api.post<{ id: string }>("/api/themes", { name, siteId: siteId || undefined, template }); onOpen(t.id); } catch (x) { toast.err(x); } };
  const addSite = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/sites", { ...site, staffToken: site.staffToken || undefined }); setSite({ name: "", ghostUrl: "", adminKey: "", staffToken: "" }); toast.ok("Site connected"); await load(); } catch (x) { toast.err(x); }
  };
  const test = async (id: string) => { try { const r = await api.post<{ title: string }>(`/api/sites/${id}/test`); toast.ok(`Connected to “${r.title}”`); } catch (x) { toast.err(x); } };

  const shown = themes.filter((t) => t.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (sort === "name" ? a.name.localeCompare(b.name) : b.updated - a.updated));
  return (
    <div className="page">
      <header className="top"><h1>Ghost-Editor</h1><span className="row"><button onClick={() => setAiOpen(true)}>AI &amp; agents</button><button onClick={onLogout}>Sign out</button></span></header>
      {aiOpen && <AiModal onClose={() => setAiOpen(false)} />}
      {toast.msg && <div className={toast.msg.err ? "toast err" : "toast"}>{toast.msg.text}</div>}
      <div className="cols">
        <section className="card">
          <h2>Themes</h2>
          <div className="row"><input placeholder="Search themes" aria-label="Search themes" value={q} onChange={(e) => setQ(e.target.value)} /><select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as any)}><option value="updated">Recent</option><option value="name">Name</option></select></div>
          <ul className="list">{shown.map((t) => (
            <li key={t.id}>
              <button className={"heart" + (t.favorite ? " on" : "")} aria-label={t.favorite ? "Unfavorite" : "Favorite"} aria-pressed={t.favorite} onClick={async () => { await api.patch(`/api/themes/${t.id}`, { favorite: !t.favorite }); await load(); }}>{t.favorite ? "♥" : "♡"}</button>
              <button className="link" onClick={() => onOpen(t.id)}>{t.name}</button>
              <span className="muted">{t.liveOn.length ? <b className="live">● live on {t.liveOn.map((x) => x.name).join(", ")}</b> : sites.find((s) => s.id === t.siteId)?.name ?? "no site"}{t.lastDeploy ? ` · ${t.lastDeploy.status.replace(/_/g, " ")} ${new Date(t.lastDeploy.at).toLocaleDateString()}` : ""}</span>
              <button className="danger" onClick={async () => { if (confirm(`Delete “${t.name}”?`)) { await api.del(`/api/themes/${t.id}`); await load(); } }}>Delete</button></li>))}
            {!shown.length && <li className="muted">{themes.length ? "No themes match." : "No themes yet."}</li>}
          </ul>
          <button className="primary" onClick={() => setGallery(true)}>+ New theme</button>
        </section>
        <section className="card">
          <h2>Ghost sites</h2>
          <ul className="list">{sites.map((s) => (
            <li key={s.id}><b>{s.name}</b><span className="muted">{s.ghostUrl}</span>
              <button onClick={() => test(s.id)}>Test</button>
              <button className="danger" onClick={async () => { if (confirm(`Remove “${s.name}”?`)) { await api.del(`/api/sites/${s.id}`); await load(); } }}>Remove</button></li>))}
            {!sites.length && <li className="muted">Connect a Ghost site to deploy to it.</li>}
          </ul>
          <form onSubmit={addSite} className="stack">
            <input placeholder="Name" value={site.name} onChange={(e) => setSite({ ...site, name: e.target.value })} required />
            <input placeholder="https://your-site.ghost.io" value={site.ghostUrl} onChange={(e) => setSite({ ...site, ghostUrl: e.target.value })} required />
            <input placeholder="Admin API key (id:secret)" type="password" autoComplete="off" value={site.adminKey} onChange={(e) => setSite({ ...site, adminKey: e.target.value })} required />
            <input placeholder="Staff token (optional)" type="password" autoComplete="off" value={site.staffToken} onChange={(e) => setSite({ ...site, staffToken: e.target.value })} />
            <button className="primary">Connect site</button>
            <p className="muted small">Keys are encrypted at rest and never shown again.</p>
          </form>
        </section>
      </div>
      {gallery && <TemplateGallery templates={templates} sites={sites} onClose={() => setGallery(false)} onCreate={createTheme} />}
    </div>
  );
}

function TemplateGallery({ templates, sites, onClose, onCreate }: { templates: Template[]; sites: Site[]; onClose: () => void; onCreate: (name: string, siteId: string, template: string) => Promise<void> }) {
  const [pick, setPick] = useState("starter"); const [name, setName] = useState(""); const [siteId, setSiteId] = useState(""); const [busy, setBusy] = useState(false);
  const chosen = templates.find((t) => t.id === pick);
  return (
    <div className="modal" onClick={onClose}><div className="card gallery" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Choose a starting point">
      <h2>Choose a starting point</h2>
      <p className="muted small">Every starter is a complete, fully editable theme. Pick Blank to build from scratch.</p>
      <div className="tpls">{templates.map((t) => (
        <button key={t.id} className={"tpl" + (t.id === pick ? " on" : "")} aria-pressed={t.id === pick} onClick={() => setPick(t.id)}>
          <span className="thumb" aria-hidden="true">{t.id === "blank" ? <span className="blank">Blank</span> : <iframe title={`${t.name} preview`} tabIndex={-1} loading="lazy" sandbox="allow-same-origin" src={`/api/templates/${t.id}/preview/home`} />}</span>
          <b>{t.name}</b><span className="muted small">{t.description}</span><span className="tags">{t.tags.map((x) => <i key={x}>{x}</i>)}</span>
        </button>))}</div>
      <form className="row create" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onCreate(name, siteId, pick); setBusy(false); }}>
        <input placeholder="Theme name" aria-label="Theme name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        <select aria-label="Site" value={siteId} onChange={(e) => setSiteId(e.target.value)}><option value="">No site yet</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <button className="primary" disabled={busy || !name.trim()}>{busy ? "Creating…" : `Create theme from ${chosen?.name ?? "template"}`}</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </form>
    </div></div>
  );
}

type AiCfg = { provider: string; baseUrl: string; model: string; hasKey: boolean; providers: Record<string, { label: string; baseUrl: string; model: string; needsKey: boolean }> };
function AiModal({ onClose }: { onClose: () => void }) {
  const [cfg, setCfg] = useState<AiCfg | null>(null); const [form, setForm] = useState({ provider: "ollama", baseUrl: "", model: "", apiKey: "" }); const [clearKey, setClearKey] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [token, setToken] = useState("");
  useEffect(() => { api.get<AiCfg>("/api/ai/config").then((c) => { setCfg(c); setForm({ provider: c.provider, baseUrl: c.baseUrl, model: c.model, apiKey: "" }); }).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  const mcpUrl = `${location.origin}/mcp`;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    try { await api.put("/api/ai/config", { provider: form.provider, baseUrl: form.baseUrl, model: form.model, ...(clearKey ? { apiKey: null } : form.apiKey ? { apiKey: form.apiKey } : {}) }); setForm((f) => ({ ...f, apiKey: "" })); setClearKey(false); setCfg(await api.get<AiCfg>("/api/ai/config")); setMsg({ ok: true, text: "Saved." }); }
    catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
  };
  const test = async () => { setMsg(null); try { const r = await api.post<{ models: string[]; modelFound: boolean | null }>("/api/ai/test"); setMsg({ ok: r.modelFound !== false, text: r.modelFound === false ? `Connected, but model “${form.model}” was not listed (${r.models.slice(0, 5).join(", ")}…).` : `Connected${r.models.length ? ` — ${r.models.length} model(s) available` : ""}.` }); } catch (x) { setMsg({ ok: false, text: (x as Error).message }); } };
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()}>
      <h2>AI &amp; agents</h2>
      <h3>Assistant model</h3>
      <p className="muted small">The in-editor assistant uses any OpenAI-compatible model. Ollama (local) is the default, so nothing leaves your machine.</p>
      {cfg && <form onSubmit={save}>
        <label>Provider<select value={form.provider} onChange={(e) => { const p = e.target.value; const d = cfg.providers[p]; setForm({ ...form, provider: p, baseUrl: d.baseUrl || form.baseUrl, model: d.model || form.model }); }}>{Object.entries(cfg.providers).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label>Base URL<input value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} required placeholder="http://127.0.0.1:11434/v1" /></label>
        <label>Model<input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required /></label>
        <label>API key {cfg.hasKey && !clearKey && <span className="muted small">(saved — leave blank to keep)</span>}<input type="password" autoComplete="off" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} placeholder={cfg.providers[form.provider]?.needsKey ? "required for this provider" : "optional"} /></label>
        {cfg.hasKey && <label className="check"><input type="checkbox" checked={clearKey} onChange={(e) => setClearKey(e.target.checked)} /> Remove the saved key</label>}
        <div className="row"><button className="primary">Save</button><button type="button" onClick={test}>Test connection</button></div>
      </form>}
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
      <h3>Connect an external agent (MCP)</h3>
      <p className="muted small">Claude Code, Hermes Agent and other MCP clients can build, edit and deploy themes through this server using your API token.</p>
      <code className="token">claude mcp add --transport http ghost-editor {mcpUrl} --header "Authorization: Bearer &lt;your API token&gt;"</code>
      <button onClick={async () => { if (confirm("Rotate the API token? Anything using the old one stops working.")) { const r = await api.post<{ apiToken: string }>("/api/token/rotate"); setToken(r.apiToken); } }}>Rotate API token</button>
      {token && <><p className="small">New token (shown once):</p><code className="token">{token}</code></>}
      <div className="row" style={{ marginTop: "1rem" }}><button onClick={onClose}>Close</button></div>
    </div></div>
  );
}
