import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type Site } from "./api.ts";
import { Editor } from "./Editor.tsx";

type Theme = { id: string; siteId: string | null; name: string; updated: number; favorite: boolean; lastDeploy: { status: string; at: number } | null; liveOn: { id: string; name: string }[] };
type CatalogItem = { repo: string; title: string; blurb: string; imported: boolean };
type Raw = { id: string; name: string; slug: string; version: string };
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
  const [name, setName] = useState(""); const [siteId, setSiteId] = useState("");
  const [catalog, setCatalog] = useState<CatalogItem[]>([]); const [raws, setRaws] = useState<Raw[]>([]);
  const [q, setQ] = useState(""); const [sort, setSort] = useState<"updated" | "name">("updated"); const [busy, setBusy] = useState("");
  const [site, setSite] = useState({ name: "", ghostUrl: "", adminKey: "", staffToken: "" });
  const toast = useToast();
  const load = useCallback(async () => { setThemes(await api.get("/api/themes")); setSites(await api.get("/api/sites")); setCatalog(await api.get("/api/catalog")); setRaws(await api.get("/api/raw-themes")); }, []);
  useEffect(() => { void load(); }, [load]);

  const addTheme = async (e: React.FormEvent) => { e.preventDefault(); try { const t = await api.post<{ id: string }>("/api/themes", { name, siteId: siteId || undefined }); onOpen(t.id); } catch (x) { toast.err(x); } };
  const addSite = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/sites", { ...site, staffToken: site.staffToken || undefined }); setSite({ name: "", ghostUrl: "", adminKey: "", staffToken: "" }); toast.ok("Site connected"); await load(); } catch (x) { toast.err(x); }
  };
  const test = async (id: string) => { try { const r = await api.post<{ title: string }>(`/api/sites/${id}/test`); toast.ok(`Connected to “${r.title}”`); } catch (x) { toast.err(x); } };

  const shown = themes.filter((t) => t.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (sort === "name" ? a.name.localeCompare(b.name) : b.updated - a.updated));
  const importTheme = async (repo: string) => { setBusy(repo); try { await api.post(`/api/catalog/${repo}/import`); toast.ok(`Imported ${repo}`); await load(); } catch (x) { toast.err(x); } setBusy(""); };
  const deployRaw = async (r: Raw) => {
    if (!sites.length) return toast.err(new Error("Connect a Ghost site first"));
    const sid = sites.length === 1 ? sites[0].id : (prompt(`Deploy “${r.name}” to which site?\n${sites.map((x, i) => `${i + 1}. ${x.name}`).join("\n")}`, "1") ?? ""); const site = sites.length === 1 ? sites[0] : sites[Number(sid) - 1]; if (!site) return;
    setBusy(r.id);
    try {
      try { await api.post(`/api/raw-themes/${r.id}/deploy`, { siteId: site.id }); }
      catch (e) { if (e instanceof ApiError && e.body.code === "live_theme" && confirm(`“${e.body.liveTheme}” is live on ${site.name}. Replace it with ${r.name}?`)) await api.post(`/api/raw-themes/${r.id}/deploy`, { siteId: site.id, confirmReplace: true }); else throw e; }
      toast.ok(`Deployed ${r.name} to ${site.name}`);
    } catch (x) { if (!(x instanceof ApiError && x.body.code === "live_theme")) toast.err(x); }
    setBusy("");
  };

  return (
    <div className="page">
      <header className="top"><h1>Ghost-Editor</h1><button onClick={onLogout}>Sign out</button></header>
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
          <form onSubmit={addTheme} className="row">
            <input placeholder="New theme name" value={name} onChange={(e) => setName(e.target.value)} required />
            <select value={siteId} onChange={(e) => setSiteId(e.target.value)}><option value="">No site</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <button className="primary">Create</button>
          </form>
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
      <section className="card" style={{ marginTop: "1rem" }}>
        <h2>Ghost theme catalog</h2>
        <p className="muted small">Ghost's free themes from GitHub. Imported themes are deployed exactly as published (they are not editable in the visual editor).</p>
        <ul className="list">{catalog.map((c) => (
          <li key={c.repo}><b>{c.title}</b><span className="muted">{c.blurb}</span>
            <button disabled={busy === c.repo} onClick={() => importTheme(c.repo)}>{busy === c.repo ? "Importing…" : c.imported ? "Re-import" : "Import"}</button></li>))}</ul>
        {raws.length > 0 && <><h3>Imported themes</h3>
          <ul className="list">{raws.map((r) => (
            <li key={r.id}><b>{r.name}</b><span className="muted">v{r.version}</span>
              <button disabled={busy === r.id} onClick={() => deployRaw(r)}>{busy === r.id ? "Deploying…" : "Deploy"}</button>
              <a className="btn" href={`/api/raw-themes/${r.id}/export.zip`} download>ZIP</a>
              <button className="danger" onClick={async () => { if (confirm(`Remove imported “${r.name}”?`)) { await api.del(`/api/raw-themes/${r.id}`); await load(); } }}>Remove</button></li>))}</ul></>}
      </section>
    </div>
  );
}
