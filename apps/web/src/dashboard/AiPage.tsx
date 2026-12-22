import { useState, useEffect, useCallback } from "react";
import { api } from "../api.ts";
import { confirmDialog, Button } from "../ui/index.ts";

type AiCfg = { briefThreshold?: number; provider: string; baseUrl: string; model: string; hasKey: boolean; providers: Record<string, { label: string; baseUrl: string; model: string; needsKey: boolean }> };
export function AiPage({ canConfigure }: { canConfigure: boolean }) {
  const [cfg, setCfg] = useState<AiCfg | null>(null); const [form, setForm] = useState({ provider: "ollama", baseUrl: "", model: "", apiKey: "", briefThreshold: 0.8 }); const [clearKey, setClearKey] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [token, setToken] = useState("");
  useEffect(() => { api.get<AiCfg>("/api/ai/config").then((c) => { setCfg(c); setForm({ provider: c.provider, baseUrl: c.baseUrl, model: c.model, apiKey: "", briefThreshold: c.briefThreshold ?? 0.8 }); }).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  // The models the chosen provider offers, for the Model dropdown. Loaded for the provider and address in the form (nothing is saved); a failure leaves a plain text box.
  const [models, setModels] = useState<string[] | null>(null); const [modelsErr, setModelsErr] = useState(""); const [loadingModels, setLoadingModels] = useState(false); const [otherModel, setOtherModel] = useState(false);
  const loadModels = useCallback(async () => {
    if (!/^https?:\/\/\S+$/.test(form.baseUrl)) { setModels(null); return; }
    setLoadingModels(true); setModelsErr("");
    try { const r = await api.post<{ models: string[] }>("/api/ai/models", { provider: form.provider, baseUrl: form.baseUrl, ...(form.apiKey ? { apiKey: form.apiKey } : {}) }); setModels(r.models); setOtherModel(false); }
    catch (x) { setModels(null); setModelsErr((x as Error).message); } finally { setLoadingModels(false); }
  }, [form.provider, form.baseUrl, form.apiKey]);
  useEffect(() => { if (!cfg || !canConfigure) return; const t = setTimeout(() => { void loadModels(); }, 600); return () => clearTimeout(t); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, form.provider, form.baseUrl]);
  const mcpUrl = `${location.origin}/mcp`;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    try { await api.put("/api/ai/config", { provider: form.provider, baseUrl: form.baseUrl, model: form.model, briefThreshold: form.briefThreshold, ...(clearKey ? { apiKey: null } : form.apiKey ? { apiKey: form.apiKey } : {}) }); setForm((f) => ({ ...f, apiKey: "" })); setClearKey(false); setCfg(await api.get<AiCfg>("/api/ai/config")); setMsg({ ok: true, text: "Saved." }); }
    catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
  };
  const test = async () => { setMsg(null); try { const r = await api.post<{ models: string[]; modelFound: boolean | null }>("/api/ai/test"); setMsg({ ok: r.modelFound !== false, text: r.modelFound === false ? `Connected, but model “${form.model}” was not listed (${r.models.slice(0, 5).join(", ")}…).` : `Connected${r.models.length ? ` — ${r.models.length} model(s) available` : ""}.` }); } catch (x) { setMsg({ ok: false, text: (x as Error).message }); } };
  return (
    <section className="wspage" aria-labelledby="ai-h">
      <h2 id="ai-h">AI &amp; agents</h2>
      <h3>Assistant model</h3>
      <p className="muted small">The in-editor assistant uses any OpenAI-compatible model. Ollama (local) is the default, so nothing leaves your machine.</p>
      {cfg && !canConfigure && <p className="muted small">Currently using <b>{cfg.providers[cfg.provider]?.label ?? cfg.provider}</b>{cfg.model ? <> ({cfg.model})</> : null}. Only an owner or admin can change the assistant model.</p>}
      {cfg && canConfigure && <form onSubmit={save}>
        <label>Provider<select value={form.provider} onChange={(e) => { const p = e.target.value; const d = cfg.providers[p]; setForm({ ...form, provider: p, baseUrl: d.baseUrl || form.baseUrl, model: d.model || form.model }); }}>{Object.entries(cfg.providers).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label>Base URL<input value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} required placeholder="http://127.0.0.1:11434/v1" /></label>
        <label>Model
          {models && !otherModel
            ? <select value={models.includes(form.model) ? form.model : "__current"} onChange={(e) => { if (e.target.value === "__other") { setOtherModel(true); return; } if (e.target.value !== "__current") setForm({ ...form, model: e.target.value }); }} aria-label="Model">
                {!models.includes(form.model) && <option value="__current">{form.model ? `${form.model} (current, not in the list)` : "Choose a model…"}</option>}
                {models.map((m) => <option key={m} value={m}>{m}</option>)}
                <option value="__other">Other (type a name)…</option>
              </select>
            : <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required />}
          <span className="muted small">{loadingModels ? "Loading the provider’s models…" : models ? `${models.length} model${models.length === 1 ? "" : "s"} available from this provider. ` : modelsErr ? `Could not list models (${modelsErr}) so type the name. ` : ""}{!loadingModels && <Button variant="link" type="button" onClick={() => { setOtherModel(false); void loadModels(); }}>Refresh the list</Button>}</span></label>
        <label>API key {cfg.hasKey && !clearKey && <span className="muted small">(saved — leave blank to keep)</span>}<input type="password" autoComplete="off" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} placeholder={cfg.providers[form.provider]?.needsKey ? "required for this provider" : "optional"} /></label>
        {cfg.hasKey && <label className="check"><input type="checkbox" checked={clearKey} onChange={(e) => setClearKey(e.target.checked)} /> Remove the saved key</label>}
        <label>Confidence needed before the assistant builds a new theme
          <input type="number" min={0.1} max={1} step={0.05} value={form.briefThreshold} onChange={(e) => setForm({ ...form, briefThreshold: Number(e.target.value) || 0.8 })} />
          <span className="muted small">The assistant interviews you first and builds once its own confidence in every area reaches this. Lower it for fewer questions; “Skip questions” always works.</span></label>
        <div className="row"><Button variant="primary" type="submit">Save</Button><Button type="button" onClick={test}>Test connection</Button></div>
      </form>}
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
      <h3>Connect an external agent (MCP)</h3>
      <p className="muted small">Claude Code, Hermes Agent and other MCP clients can build, edit and deploy themes through this server using your API token.</p>
      <code className="token">claude mcp add --transport http ghost-editor {mcpUrl} --header "Authorization: Bearer &lt;your API token&gt;"</code>
      <Button onClick={async () => { if (await confirmDialog({ message: "Rotate the API token? Anything using the old one stops working.", confirmLabel: "Rotate token", danger: true })) { const r = await api.post<{ apiToken: string }>("/api/token/rotate"); setToken(r.apiToken); } }}>Rotate API token</Button>
      {token && <><p className="small">New token (shown once):</p><code className="token">{token}</code></>}
    </section>
  );
}
