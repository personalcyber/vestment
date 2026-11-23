import { useCallback, useEffect, useRef, useState } from "react";
import { Logo, LegalFooter, ThemePicker } from "./Logo.tsx";
import { api, setReauthHandler, type Me, type Site } from "./api.ts";
import { Admin, SiteAccess } from "./Admin.tsx";
import { Auth, ReauthDialog } from "./Login.tsx";
import { Security } from "./Security.tsx";
import { Editor } from "./Editor.tsx";
import { ContentEditor } from "./Content.tsx";

export type Focus = { page: string; find?: "placeholder_link" | "img_alt_missing" | "h1_multiple" | "h1_missing" };
type Theme = { id: string; siteId: string | null; name: string; updated: number; favorite: boolean; lastDeploy: { status: string; at: number } | null; liveOn: { id: string; name: string }[] };
type Template = { id: string; name: string; description: string; tags: string[] };
export const useToast = () => {
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(null), 6000); return () => clearTimeout(t); } }, [msg]);
  return { msg, ok: (text: string) => setMsg({ text }), err: (e: unknown) => setMsg({ text: (e as Error).message, err: true }) };
};

export function App() {
  const [state, setState] = useState<"loading" | "setup" | "login" | "in">("loading"); const [me, setMe] = useState<Me | null>(null);
  const invite = new URLSearchParams(location.search).get("invite");
  const [reauth, setReauth] = useState<((ok: boolean) => void) | null>(null);
  useEffect(() => { setReauthHandler(() => new Promise<boolean>((resolve) => setReauth(() => (ok: boolean) => { setReauth(null); resolve(ok); }))); return () => setReauthHandler(null); }, []);
  // The open theme lives in the URL hash so reload and back/forward work.
  const fromHash = () => /^#\/theme\/([\w-]+)$/.exec(location.hash)?.[1] ?? null;
  const [openTheme, setOpenThemeState] = useState<string | null>(fromHash);
  const [focus, setFocus] = useState<Focus | null>(null);
  const setOpenTheme = (id: string | null, f?: Focus) => { setFocus(f ?? null); location.hash = id ? `/theme/${id}` : ""; setOpenThemeState(id); };
  useEffect(() => { const h = () => setOpenThemeState(fromHash()); addEventListener("hashchange", h); return () => removeEventListener("hashchange", h); }, []);

  const check = useCallback(async () => {
    try {
      const s = await api.get<{ setupRequired: boolean }>("/api/auth/status");
      if (s.setupRequired && !invite) return setState("setup");
      setMe(await api.get<Me>("/api/auth/me")); setState("in");
    } catch { setMe(null); setState("login"); }
  }, [invite]);
  useEffect(() => { void check(); }, [check]);
  const logout = async () => { await api.post("/api/auth/logout"); setMe(null); setState("login"); };

  let view: React.ReactNode; let inEditor = false;
  if (state === "loading") view = <div className="center">Loading…</div>;
  else if (state === "setup" || state === "login") view = <Auth mode={state} onDone={check} invite={invite} />;
  else if (me?.needsEnrolment) view = <div className="center"><div className="card wide"><h2>Set up two-step verification</h2><p>Your administrator requires an authenticator app or a passkey before you can continue. Set one up below, then continue.</p>
      <div className="row"><button className="primary" onClick={check}>I have set one up — continue</button><button onClick={logout}>Sign out</button></div></div><Security me={me} onClose={check} /></div>;
  else if (openTheme) { inEditor = true; view = <Editor themeId={openTheme} focus={focus} onBack={() => setOpenTheme(null)} />; }
  else view = <Dashboard me={me!} onOpen={setOpenTheme} onLogout={logout} />;
  return <>{!inEditor && !me && <ThemePicker className="floating" />}{view}{!inEditor && state !== "loading" && <LegalFooter />}{reauth && <ReauthDialog onResult={reauth} />}</>;
}

function Dashboard({ me, onOpen, onLogout }: { me: Me; onOpen: (id: string, focus?: Focus) => void; onLogout: () => void }) {
  const siteRole = (siteId: string | null) => (me.role !== "user" ? "manager" : siteId ? me.sites.find((x) => x.siteId === siteId)?.role ?? "viewer" : "editor");
  const canCreateSite = me.perms.includes("site.create"); const isAdmin = me.perms.includes("admin.users");
  const [notice, setNotice] = useState(false); // shown once to a lone owner: accounts now exist
  useEffect(() => { if (me.role !== "owner") return; try { if (localStorage.getItem("gb-accounts-notice")) return; } catch { /* storage unavailable */ } api.get<unknown[]>("/api/users").then((u) => setNotice(u.length === 1)).catch(() => {}); }, [me.role]);
  const dismissNotice = () => { setNotice(false); try { localStorage.setItem("gb-accounts-notice", "1"); } catch { /* storage unavailable */ } };
  const [secOpen, setSecOpen] = useState(false); const [adminOpen, setAdminOpen] = useState(false); const [accessSite, setAccessSite] = useState<Site | null>(null);
  const [themes, setThemes] = useState<Theme[]>([]); const [sites, setSites] = useState<Site[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]); const [gallery, setGallery] = useState(false); const [aiOpen, setAiOpen] = useState(false); const [acctOpen, setAcctOpen] = useState(false); const [integOpen, setIntegOpen] = useState(false); const [copySite, setCopySite] = useState<Site | null>(null); const [bulkSite, setBulkSite] = useState<Site | null>(null); const [speedSite, setSpeedSite] = useState<Site | null>(null); const [editSite, setEditSite] = useState<Site | null>(null); const [themesSite, setThemesSite] = useState<Site | null>(null); const [auditSite, setAuditSite] = useState<Site | null>(null);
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
  const switchTheme = async (s: Site, themeId: string) => {
    const t = themes.find((x) => x.id === themeId); if (!t || t.siteId === s.id) { if (t) { try { await api.patch(`/api/themes/${t.id}`, { siteId: s.id }); await load(); } catch (e) { toast.err(e); } } return; }
    const from = t.siteId ? sites.find((x) => x.id === t.siteId)?.name : "";
    if (from && !confirm(`Move “${t.name}” from ${from} to ${s.name}? It will deploy to ${s.name} from now on. Nothing on either Ghost site changes until you deploy.`)) return;
    try { await api.patch(`/api/themes/${t.id}`, { siteId: s.id }); toast.ok(`“${t.name}” is now linked to ${s.name}`); await load(); } catch (e) { toast.err(e); }
  };
  const [siteState, setSiteState] = useState<Record<string, { ok: boolean; text: string; at: number } | "busy">>({});
  const test = async (id: string) => { setSiteState((m) => ({ ...m, [id]: "busy" })); try { const r = await api.post<{ title: string; staff: { ok: boolean; message: string } | null }>(`/api/sites/${id}/test`); if (r.staff && !r.staff.ok) { toast.err(new Error(`Connected to “${r.title}”, but ${r.staff.message}`)); setSiteState((m) => ({ ...m, [id]: { ok: false, text: r.staff!.message, at: Date.now() } })); } else { toast.ok(`Connected to “${r.title}”${r.staff ? `. ${r.staff.message}` : ""}`); setSiteState((m) => ({ ...m, [id]: { ok: true, text: "Connected", at: Date.now() } })); } } catch (x) { toast.err(x); setSiteState((m) => ({ ...m, [id]: { ok: false, text: (x as Error).message, at: Date.now() } })); } };

  const shown = themes.filter((t) => t.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (sort === "name" ? a.name.localeCompare(b.name) : b.updated - a.updated));
  return (
    <div className="page">
      <header className="top"><h1><Logo size={30} />Vestment</h1><span className="row topbtns"><ThemePicker /><span className="who small muted" title={`Signed in as ${me.username}`}>{me.username === me.role ? me.role : `${me.username} · ${me.role}`}</span><button onClick={() => setAiOpen(true)}>AI &amp; agents</button>{me.perms.includes("admin.settings") && <button onClick={() => setIntegOpen(true)}>Integrations</button>}{isAdmin && <button onClick={() => setAdminOpen(true)}>Admin</button>}<button onClick={() => setSecOpen(true)}>Security</button><button onClick={() => setAcctOpen(true)}>Account</button><button onClick={onLogout}>Sign out</button></span></header>
      {aiOpen && <AiModal canConfigure={me.perms.includes("admin.settings")} onClose={() => setAiOpen(false)} />}
      {secOpen && <Security me={me} onClose={() => setSecOpen(false)} />}
      {adminOpen && <Admin me={me} onClose={() => setAdminOpen(false)} />}
      {accessSite && <SiteAccess site={accessSite} onClose={() => setAccessSite(null)} />}
      {integOpen && <IntegrationsModal onClose={() => setIntegOpen(false)} />}
      {acctOpen && <AccountModal me={me} onClose={() => setAcctOpen(false)} onDeleted={() => location.replace(location.pathname)} />}
      {auditSite && <AuditModal site={auditSite} themes={themes} onOpen={onOpen} onClose={() => setAuditSite(null)} />}
      {themesSite && <SiteThemesModal site={themesSite} onOpen={(id, msg) => { setThemesSite(null); toast.ok(msg); onOpen(id); }} onClose={() => setThemesSite(null)} />}
      {editSite && <SiteEditModal site={editSite} onClose={() => setEditSite(null)} onSaved={async (msg) => { setEditSite(null); toast.ok(msg); await load(); }} />}
      {bulkSite && <ContentEditor site={bulkSite} onClose={() => setBulkSite(null)} />}
      {copySite && <CopyContentModal site={copySite} sites={sites} onClose={() => setCopySite(null)} />}
      {speedSite && <SpeedModal site={speedSite} onClose={() => setSpeedSite(null)} />}
      {toast.msg && <div className={toast.msg.err ? "toast err" : "toast"}>{toast.msg.text}</div>}
      {notice && <div className="warnbox" role="status" data-testid="accounts-notice"><span><b>Accounts are now supported.</b> You can invite people, give each one access to the sites they need, and turn on two-step verification or passkeys. Your API token still works. Look under <b>Admin</b> and <b>Security</b>.</span><button onClick={dismissNotice}>Got it</button></div>}
      <div className="cols">
        <section className="card">
          <h2>Themes</h2>
          <div className="row"><input placeholder="Search themes" aria-label="Search themes" value={q} onChange={(e) => setQ(e.target.value)} /><select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as any)}><option value="updated">Recent</option><option value="name">Name</option></select></div>
          <ul className="list">{shown.map((t) => (
            <li key={t.id} className="themerow">
              <button className={"heart" + (t.favorite ? " on" : "")} aria-label={t.favorite ? "Unfavorite" : "Favorite"} aria-pressed={t.favorite} onClick={async () => { await api.patch(`/api/themes/${t.id}`, { favorite: !t.favorite }); await load(); }}>{t.favorite ? "♥" : "♡"}</button>
              <button className="thumbbtn" aria-label={`Open ${t.name}`} tabIndex={-1} onClick={() => onOpen(t.id)}><span className="dthumb" aria-hidden="true"><iframe title={`${t.name} thumbnail`} tabIndex={-1} loading="lazy" sandbox="allow-same-origin" src={`/api/themes/${t.id}/preview/home?thumb=1&v=${t.updated}`} /></span></button>
              <span className="thebody"><button className="link thename" title={t.name} onClick={() => onOpen(t.id)}>{t.name}</button>
              <span className="muted themeta">{t.liveOn.length ? <b className="live">● live on {t.liveOn.map((x) => x.name).join(", ")}</b> : sites.find((s) => s.id === t.siteId)?.name ?? "no site"}{t.lastDeploy ? ` · ${t.lastDeploy.status.replace(/_/g, " ")} ${new Date(t.lastDeploy.at).toLocaleDateString()}` : ""}</span></span>
              <span className="theacts">{siteRole(t.siteId) !== "viewer" && <button onClick={async () => { const n = prompt("Rename theme", t.name)?.trim().slice(0, 80); if (n && n !== t.name) { try { await api.post(`/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: n }] }); toast.ok("Renamed"); await load(); } catch (e) { toast.err(e); } } }}>Rename</button>}
              {siteRole(t.siteId) !== "viewer" && <button className="danger" onClick={async () => { if (confirm(`Delete “${t.name}”?`)) { await api.del(`/api/themes/${t.id}`); await load(); } }}>Delete</button>}</span></li>))}
            {!shown.length && <li className="muted">{themes.length ? "No themes match." : "No themes yet."}</li>}
          </ul>
          <button className="primary" onClick={() => setGallery(true)}>+ New theme</button>
        </section>
        <section className="card">
          <h2 className="siteshead">Ghost sites{sites.length > 0 && <span className="count" aria-label={`${sites.length} connected`}>{sites.length}</span>}</h2>
          <ul className="sitelist">{sites.map((s) => { const role = siteRole(s.id); const mine = themes.filter((t) => t.siteId === s.id); const live = themes.find((t) => t.liveOn.some((x) => x.id === s.id)); let host = s.ghostUrl; try { host = new URL(s.ghostUrl).host; } catch { /* keep as typed */ }
            return (
            <li key={s.id} className="sitecard">
              <div className="sitehead"><span className="siteicon" aria-hidden="true">{(s.name.trim()[0] ?? "?").toUpperCase()}</span><span className="sitenames"><b className="sitetitle" title={s.name}>{s.name}</b>
                <span className="sitelinks small"><a className="siteurl" href={s.ghostUrl} target="_blank" rel="noreferrer noopener" title={`Open ${s.ghostUrl}`}>{host} ↗</a>{role && role !== "viewer" && <a className="siteurl" href={`${s.ghostUrl.replace(/\/+$/, "")}/ghost/`} target="_blank" rel="noreferrer noopener" title="Open Ghost admin in a new tab">Ghost admin ↗</a>}</span></span>{role && <span className={`rolebadge role-${role}`}>{role}</span>}</div>
              <p className="muted small sitefacts"><span className="sitechip">{mine.length} theme{mine.length === 1 ? "" : "s"}</span>{live ? <span className="sitechip on" title={live.lastDeploy ? `Last deploy ${new Date(live.lastDeploy.at).toLocaleString()}` : undefined}>● Live: {live.name}{live.lastDeploy ? ` · ${new Date(live.lastDeploy.at).toLocaleDateString()}` : ""}</span> : <span className="sitechip">Nothing deployed from here</span>}
                {siteState[s.id] === "busy" ? <span className="sitechip" role="status">Testing…</span> : siteState[s.id] ? <span className={`sitechip ${(siteState[s.id] as any).ok ? "on" : "bad"}`} role="status" title={(siteState[s.id] as any).text}>{(siteState[s.id] as any).ok ? "✓ Connected" : "✕ " + (siteState[s.id] as any).text.slice(0, 60)} · {new Date((siteState[s.id] as any).at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span> : null}</p>
              {role !== "viewer" && themes.length > 0 && (() => { const cur = [...mine].sort((a, b) => b.updated - a.updated)[0]; const ok = themes.filter((t) => siteRole(t.siteId) !== "viewer"); const otherSites = ok.filter((t) => t.siteId && t.siteId !== s.id), free = ok.filter((t) => !t.siteId);
                const opt = (t: Theme) => <option key={t.id} value={t.id}>{t.name}{t.liveOn.some((x) => x.id === s.id) ? " (live)" : ""}</option>;
                return <div className="siteswitch"><label className="small muted" htmlFor={`sw-${s.id}`}>Theme</label>
                  <select id={`sw-${s.id}`} value={cur?.id ?? ""} onChange={(e) => switchTheme(s, e.target.value)} aria-label={`Theme linked to ${s.name}`}>
                    {!cur && <option value="" disabled>Choose a theme…</option>}
                    {mine.length > 0 && <optgroup label="Linked to this site">{mine.map(opt)}</optgroup>}
                    {free.length > 0 && <optgroup label="Not linked to a site">{free.map(opt)}</optgroup>}
                    {otherSites.length > 0 && <optgroup label="Linked to another site (moves it here)">{otherSites.map((t) => <option key={t.id} value={t.id}>{t.name} — {sites.find((x) => x.id === t.siteId)?.name ?? "other site"}</option>)}</optgroup>}
                  </select>{cur && <button onClick={() => onOpen(cur.id)} title="Open this theme in the editor">Open</button>}</div>; })()}
              <div className="siteacts" role="group" aria-label={`Actions for ${s.name}`}>
                {role === "manager" && <button onClick={() => setBulkSite(s)}>Bulk edit content</button>}
                {role !== "viewer" && <><button onClick={() => setAuditSite(s)}>SEO audit</button><button onClick={() => setSpeedSite(s)}>Speed test</button></>}
                {role === "manager" && <MoreMenu label={`More actions for ${s.name}`} items={[
                  { label: "Edit connection…", run: () => setEditSite(s) },
                  { label: "Themes on this site…", run: () => setThemesSite(s) },
                  { label: siteState[s.id] === "busy" ? "Testing…" : "Test connection", run: () => test(s.id), disabled: siteState[s.id] === "busy" },
                  { label: "Who has access…", run: () => setAccessSite(s) },
                  ...(sites.length > 1 ? [{ label: "Copy content in…", run: () => setCopySite(s) }] : []),
                  { label: "Remove site", danger: true, run: async () => { if (confirm(`Remove “${s.name}” from Vestment? Its themes here are kept; the Ghost site itself is not touched.`)) { await api.del(`/api/sites/${s.id}`); await load(); } } },
                ]} />}
              </div></li>); })}
            {!sites.length && <li className="muted">{canCreateSite ? "Connect a Ghost site to deploy to it." : "No sites yet. Ask an admin to give you access to one."}</li>}
          </ul>
          {canCreateSite && <details className="connect" open={!sites.length}><summary>+ Connect a site</summary><form onSubmit={addSite} className="stack">
            <input placeholder="Name" value={site.name} onChange={(e) => setSite({ ...site, name: e.target.value })} required />
            <input placeholder="https://your-site.ghost.io" value={site.ghostUrl} onChange={(e) => setSite({ ...site, ghostUrl: e.target.value })} required />
            <input placeholder="Admin API key (id:secret)" type="password" autoComplete="off" value={site.adminKey} onChange={(e) => setSite({ ...site, adminKey: e.target.value })} required />
            <input placeholder="Staff token (optional)" type="password" autoComplete="off" value={site.staffToken} onChange={(e) => setSite({ ...site, staffToken: e.target.value })} />
            <button className="primary">Connect site</button>
            <p className="muted small">Keys are encrypted at rest and never shown again.</p>
          </form></details>}
        </section>
      </div>
      {gallery && <TemplateGallery templates={templates} sites={sites} onClose={() => setGallery(false)} onCreate={createTheme} />}
    </div>
  );
}

/** Change a connected site's name, address, Admin API key or staff token. Keys are never shown again: a blank field keeps what is stored. */
type MenuItem = { label: string; run: () => void | Promise<void>; danger?: boolean; disabled?: boolean };
function MoreMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false); const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector<HTMLElement>("button")?.focus(); } };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <span className="moremenu" ref={box}>
      <button aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>More ▾</button>
      {open && <ul className="moremenu-list" role="menu">{items.map((i) => <li key={i.label} role="none"><button role="menuitem" className={i.danger ? "danger" : ""} disabled={i.disabled} onClick={() => { setOpen(false); void i.run(); }}>{i.label}</button></li>)}</ul>}
    </span>
  );
}

type SiteTheme = { name: string; active: boolean; importable: boolean; reason?: string };
/** Themes installed on the Ghost site, and a way to bring one back as an editable copy (second editor, recovery). */
function SiteThemesModal({ site, onOpen, onClose }: { site: Site; onOpen: (id: string, msg: string) => void; onClose: () => void }) {
  const [list, setList] = useState<SiteTheme[] | null>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState("");
  useEffect(() => { api.get<{ themes: SiteTheme[] }>(`/api/sites/${site.id}/themes`).then((r) => setList(r.themes)).catch((x) => { setErr((x as Error).message); setList([]); }); }, [site.id]);
  const doImport = async (name: string) => {
    setErr(""); setBusy(name);
    try { const r = await api.post<{ theme: { id: string }; warnings: string[] }>(`/api/sites/${site.id}/themes/import`, { name }); onOpen(r.theme.id, r.warnings.length ? `Imported with notes: ${r.warnings.join(" ")}` : "Imported as a new theme"); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(""); }
  };
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Themes on ${site.name}`}>
      <h2>Themes on {site.name}</h2>
      <p className="muted small">Bring a theme built by Vestment back as a new, editable copy linked to this site: its sections, design settings and pictures (never credentials). Nothing on the site is changed. Themes deployed by an older editor have no manifest; deploy them once from the editor that built them, then import.</p>
      {list === null && <p className="muted" role="status">Reading the site’s themes…</p>}
      {list && list.length === 0 && !err && <p className="muted">No themes of your own are installed on this site.</p>}
      {list && list.length > 0 && <ul className="stack" aria-label="Installed themes">{list.map((t) => (
        <li key={t.name} className="row"><span><b>{t.name}</b>{t.active && <span className="badge"> active</span>}<br /><span className="muted small">{t.importable ? "Can be imported" : t.reason ?? "Cannot be imported"}</span></span>
          <button className="primary" disabled={!t.importable || !!busy} onClick={() => doImport(t.name)}>{busy === t.name ? "Importing…" : "Import"}</button></li>))}</ul>}
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row"><button type="button" onClick={onClose}>Close</button></div>
    </div></div>
  );
}

function SiteEditModal({ site, onClose, onSaved }: { site: Site; onClose: () => void; onSaved: (msg: string) => Promise<void> }) {
  const [f, setF] = useState({ name: site.name, ghostUrl: site.ghostUrl, adminKey: "", staffToken: "" });
  const [removeStaff, setRemoveStaff] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const patch: Record<string, unknown> = {};
      if (f.name.trim() !== site.name) patch.name = f.name.trim();
      if (f.ghostUrl.trim() !== site.ghostUrl) patch.ghostUrl = f.ghostUrl.trim();
      if (f.adminKey.trim()) patch.adminKey = f.adminKey.trim();
      if (f.staffToken.trim()) patch.staffToken = f.staffToken.trim(); else if (removeStaff) patch.staffToken = "";
      if (!Object.keys(patch).length) { onClose(); return; }
      await api.patch(`/api/sites/${site.id}`, patch);
      let msg = "Site updated";
      try { const r = await api.post<{ title: string; staff: { ok: boolean; message: string } | null }>(`/api/sites/${site.id}/test`); msg = `Site updated. Connected to “${r.title}”${r.staff ? `. ${r.staff.message}` : ""}`; if (r.staff && !r.staff.ok) { setErr(`Saved, but ${r.staff.message}. Copy the whole token from Ghost Admin → your profile → Staff access token.`); return; } } catch (x) { msg = `Site updated, but the connection test failed: ${(x as Error).message}`; }
      await onSaved(msg);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Edit ${site.name}`}>
      <h2>Edit site</h2>
      <form onSubmit={save} className="stack">
        <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
        <label>Address<input value={f.ghostUrl} onChange={(e) => setF({ ...f, ghostUrl: e.target.value })} required /></label>
        <label>Admin API key <span className="muted small">{site.hasAdminKey ? "· saved" : "· not set"}</span>
          <input type="password" autoComplete="off" placeholder="Leave blank to keep the saved key (id:secret)" value={f.adminKey} onChange={(e) => setF({ ...f, adminKey: e.target.value })} /></label>
        <label>Staff access token <span className="muted small">{site.hasStaffToken && !removeStaff ? "· saved" : "· not set"}</span>
          <input type="password" autoComplete="off" placeholder={site.hasStaffToken ? "Leave blank to keep the saved token" : "Paste a staff token (id:secret)"} value={f.staffToken} disabled={removeStaff} onChange={(e) => setF({ ...f, staffToken: e.target.value })} /></label>
        {site.hasStaffToken && <label className="check small"><input type="checkbox" checked={removeStaff} onChange={(e) => setRemoveStaff(e.target.checked)} /> Remove the saved staff token</label>}
        <p className="muted small">Ghost 6 only lets a staff access token change site settings (accent colour, fonts, navigation, logo). Find yours in Ghost Admin under your profile → Staff access token. Keys are encrypted at rest and never shown again.</p>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? "Saving…" : "Save & test"}</button><button type="button" onClick={onClose}>Cancel</button></div>
      </form>
    </div></div>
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
function AiModal({ onClose, canConfigure }: { onClose: () => void; canConfigure: boolean }) {
  const [cfg, setCfg] = useState<AiCfg | null>(null); const [form, setForm] = useState({ provider: "ollama", baseUrl: "", model: "", apiKey: "" }); const [clearKey, setClearKey] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [token, setToken] = useState("");
  useEffect(() => { api.get<AiCfg>("/api/ai/config").then((c) => { setCfg(c); setForm({ provider: c.provider, baseUrl: c.baseUrl, model: c.model, apiKey: "" }); }).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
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
    try { await api.put("/api/ai/config", { provider: form.provider, baseUrl: form.baseUrl, model: form.model, ...(clearKey ? { apiKey: null } : form.apiKey ? { apiKey: form.apiKey } : {}) }); setForm((f) => ({ ...f, apiKey: "" })); setClearKey(false); setCfg(await api.get<AiCfg>("/api/ai/config")); setMsg({ ok: true, text: "Saved." }); }
    catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
  };
  const test = async () => { setMsg(null); try { const r = await api.post<{ models: string[]; modelFound: boolean | null }>("/api/ai/test"); setMsg({ ok: r.modelFound !== false, text: r.modelFound === false ? `Connected, but model “${form.model}” was not listed (${r.models.slice(0, 5).join(", ")}…).` : `Connected${r.models.length ? ` — ${r.models.length} model(s) available` : ""}.` }); } catch (x) { setMsg({ ok: false, text: (x as Error).message }); } };
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()}>
      <h2>AI &amp; agents</h2>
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
          <span className="muted small">{loadingModels ? "Loading the provider’s models…" : models ? `${models.length} model${models.length === 1 ? "" : "s"} available from this provider. ` : modelsErr ? `Could not list models (${modelsErr}) so type the name. ` : ""}{!loadingModels && <button type="button" className="link" onClick={() => { setOtherModel(false); void loadModels(); }}>Refresh the list</button>}</span></label>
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

type AIssue = { id: string; severity: "fix" | "improve"; code: string; url: string; type: string; slug?: string; message: string; detail?: string; fixable?: "title" | "meta_description" | "site_description" | "og_image" | "redirect" | "post_alt" | "post_heading"; items?: string[]; resolved?: boolean };
type AReport = { summary: { pages: number; fix: number; improve: number }; issues: AIssue[]; notes: string[] };
type AView = { id: string; status: string; progress: { done: number; total: number }; error?: string; created: number; report?: AReport };
const FIX_LIMIT = { title: 60, meta_description: 160, site_description: 160, og_image: 500, redirect: 300 } as const;
const CODE_LABEL: Record<string, string> = {
  title_missing: "No title", title_long: "Title too long", title_short: "Title too short", meta_description_missing: "No meta description", meta_description_long: "Description too long", meta_description_short: "Description too short",
  h1_missing: "No main heading", h1_multiple: "Several main headings", og_image_missing: "No sharing image", page_noindex: "Set to noindex", img_alt_missing: "Images without alt text", post_img_alt_missing: "Pictures in the post without alt text", post_heading_levels: "Wrong heading levels in the post", placeholder_link: "Links that go nowhere",
  broken_link: "Broken link", page_error: "Page won't load", duplicate_title: "Duplicate title", duplicate_description: "Duplicate description", sitemap_missing: "Sitemap problem", sitemap_invalid: "Sitemap invalid",
  robots_missing: "No robots.txt", robots_no_sitemap: "robots.txt lacks sitemap", site_description_short: "Site description", www_variant: "www / non-www", http_no_redirect: "http not redirected",
};
type SpeedMetric = { id: string; label: string; display: string; rating: string };
type SpeedView = { url: string; strategy: string; at: number; score: number | null; metrics: SpeedMetric[]; field: Record<string, string> | null; fixes: { id: string; title: string; plain: string }[] };
const RATING_TEXT: Record<string, string> = { good: "Good", "needs-work": "Needs work", poor: "Poor", unknown: "No data" };
type CopyReport = { created: Record<string, number>; replaced: Record<string, number>; skipped: { kind: string; slug: string; reason: string }[]; images: { copied: number; failed: string[] }; notes: string[] };
/** Copy posts, pages and tags from another connected site into this one. */
function CopyContentModal({ site, sites, onClose }: { site: Site; sites: Site[]; onClose: () => void }) {
  const others = sites.filter((x) => x.id !== site.id); const [from, setFrom] = useState(others[0]?.id ?? ""); const [o, setO] = useState({ posts: true, pages: true, tags: true, replaceExisting: false });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [rep, setRep] = useState<CopyReport | null>(null);
  const go = async () => { if (o.replaceExisting && !confirm(`Posts and pages on “${site.name}” that share an address with one being copied will be overwritten. Continue?`)) return; setBusy(true); setErr(""); setRep(null); try { setRep(await api.post<CopyReport>(`/api/sites/${site.id}/copy-content`, { fromSiteId: from, ...o })); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const sum = (m: Record<string, number>) => Object.entries(m).map(([k, n]) => `${n} ${k}`).join(", ") || "nothing";
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Copy content into ${site.name}`}>
      <h2>Copy content into {site.name}</h2>
      <p className="muted small">Copies from another connected site, including drafts, and uploads their pictures here. Nothing is deleted and no emails are sent.</p>
      <label>Copy from<select value={from} onChange={(e) => setFrom(e.target.value)}>{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <div className="row wrap">{(["posts", "pages", "tags"] as const).map((k) => <label key={k} className="inline"><input type="checkbox" checked={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.checked })} /> {k[0].toUpperCase() + k.slice(1)}</label>)}</div>
      <label className="inline"><input type="checkbox" checked={o.replaceExisting} onChange={(e) => setO({ ...o, replaceExisting: e.target.checked })} /> Replace posts and pages that already exist here (same address). Otherwise they are skipped.</label>
      {err && <p className="error">{err}</p>}
      {rep && <div role="status" className="warnbox"><span><b>Done.</b> Created {sum(rep.created)}; replaced {sum(rep.replaced)}; {rep.images.copied} pictures copied; {rep.skipped.length} skipped.{rep.notes.map((n) => <span key={n} className="muted small"><br />{n}</span>)}
        {rep.skipped.length > 0 && <details><summary>Skipped</summary><ul>{rep.skipped.map((k) => <li key={k.kind + k.slug}>{k.kind} “{k.slug}”: {k.reason}</li>)}</ul></details>}</span></div>}
      <div className="row"><button className="primary" disabled={busy || !from || !(o.posts || o.pages || o.tags)} onClick={go}>{busy ? "Copying… this can take a minute" : "Copy"}</button><button onClick={onClose}>Close</button></div>
    </div></div>
  );
}

function SpeedModal({ site, onClose }: { site: Site; onClose: () => void }) {
  const [strategy, setStrategy] = useState<"mobile" | "desktop">("mobile"); const [saved, setSaved] = useState<Record<string, SpeedView>>({}); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { api.get<Record<string, SpeedView>>(`/api/sites/${site.id}/speed`).then(setSaved).catch(() => {}); }, [site.id]);
  const run = async () => { setBusy(true); setErr(""); try { const r = await api.post<SpeedView>(`/api/sites/${site.id}/speed?strategy=${strategy}`); setSaved((s) => ({ ...s, [strategy]: r })); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const r = saved[strategy];
  return (
    <div className="modal" onClick={onClose}><div className="card gallery" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Speed test for ${site.name}`}>
      <h2>Speed test — {site.name}</h2>
      <p className="muted small">Uses Google PageSpeed Insights on {site.ghostUrl}. It takes up to a minute. Nothing is changed.</p>
      <div className="row wrap"><label>Device <select value={strategy} onChange={(e) => setStrategy(e.target.value as "mobile" | "desktop")}><option value="mobile">Phone</option><option value="desktop">Computer</option></select></label>
        <button className="primary" onClick={run} disabled={busy}>{busy ? "Testing…" : r ? "Test again" : "Run speed test"}</button>
        {r && <span className="muted small">{new Date(r.at).toLocaleString()}</span>}</div>
      {err && <p className="err" role="alert">{err}</p>}
      {r && <div className="speed">
        <p className={"speed-score s-" + (r.score === null ? "unknown" : r.score >= 90 ? "good" : r.score >= 50 ? "needs-work" : "poor")} aria-label={`Score ${r.score ?? "unknown"} out of 100`}><b>{r.score ?? "–"}</b><span className="muted"> / 100</span></p>
        <ul className="speed-metrics">{r.metrics.map((m) => <li key={m.id} className={"s-" + m.rating}><span>{m.label}</span><b>{m.display || "–"}</b><span className="speed-pill">{RATING_TEXT[m.rating]}</span></li>)}</ul>
        {r.field && <p className="muted small">What real visitors experience (Google's data): {(["lcp", "cls", "inp"] as const).filter((k) => r.field![k] && r.field![k] !== "unknown").map((k) => `${k.toUpperCase()} ${RATING_TEXT[r.field![k]].toLowerCase()}`).join(" · ") || "not enough visits yet"}</p>}
        <h3>What to fix first</h3>
        {r.fixes.length ? <ol className="speed-fixes">{r.fixes.map((f) => <li key={f.id}><b>{f.title}</b><br /><span className="muted">{f.plain}</span></li>)}</ol> : <p className="muted">Nothing on our short list needs attention.</p>}
      </div>}
      <div className="row"><button onClick={onClose}>Close</button></div>
    </div></div>
  );
}

function AuditModal({ site, themes, onOpen, onClose }: { site: Site; themes: Theme[]; onOpen: (id: string, focus?: Focus) => void; onClose: () => void }) {
  // The theme this site runs (or, failing that, any theme linked to it) is the one the issue belongs to.
  const themeFor = themes.find((t) => t.liveOn.some((x) => x.id === site.id)) ?? themes.find((t) => t.siteId === site.id);
  const EDITOR_PAGES = ["home", "posts", "post", "page", "tag", "author", "error"];
  // Addresses visitors asked for that don't exist (reported by the 404 page of a theme deployed from here).
  const [missing, setMissing] = useState<{ path: string; count: number; last: number; referrer: string; kind?: string; page?: string }[]>([]); const [mmsg, setMmsg] = useState("");
  useEffect(() => { api.get<typeof missing>(`/api/sites/${site.id}/missing`).then(setMissing).catch(() => {}); }, [site.id]);
  const redirectMissing = async (path: string) => {
    if (!themeFor) return; const to = prompt(`Send visitors who ask for ${path} to which address? (for example /new-page/)`); if (!to) return;
    try {
      const v = await api.get<{ theme: { redirects: { from: string; to: string; permanent: boolean }[] } }>(`/api/themes/${themeFor.id}`);
      await api.post(`/api/themes/${themeFor.id}/commands`, { commands: [{ op: "setRedirects", redirects: [...(v.theme.redirects ?? []).filter((r) => r.from !== path), { from: path, to: to.trim(), permanent: true }] }] });
      setMmsg(`Redirect from ${path} added to “${themeFor.name}”. It goes live the next time you deploy.`);
    } catch (e) { setMmsg((e as Error).message); }
  };
  const [audit, setAudit] = useState<AView | null>(null); const [tab, setTab] = useState<"all" | "fix" | "improve">("all");
  const [sel, setSel] = useState<Set<string>>(new Set()); const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(""); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const poll = async (id: string) => { for (;;) { const v = await api.get<AView>(`/api/audits/${id}`); setAudit(v); if (v.status !== "running") return v; await new Promise((r) => setTimeout(r, 600)); } };
  useEffect(() => { void (async () => { try { const list = await api.get<AView[]>(`/api/sites/${site.id}/audits`); if (list[0]) await poll(list[0].id); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } })(); }, [site.id]);
  const run = async () => { setMsg(null); setBusy("run"); setSel(new Set()); setDrafts({}); try { const a = await api.post<AView>(`/api/sites/${site.id}/audit`); setAudit(a); await poll(a.id); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(""); };
  const rep = audit?.report; const open = (rep?.issues ?? []).filter((i) => !i.resolved);
  const shown = (rep?.issues ?? []).filter((i) => tab === "all" || i.severity === tab);
  const isPostFix = (i: AIssue) => i.fixable === "post_alt" || i.fixable === "post_heading";
  const fixableOpen = open.filter((i) => i.fixable && !isPostFix(i));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const suggest = async () => {
    const ids = [...sel].filter((id) => !drafts[id]); if (!ids.length) return; setBusy("suggest"); setMsg(null);
    try {
      for (let k = 0; k < ids.length; k += 5) {
        const r = await api.post<{ suggestions: { issueId: string; value?: string; error?: string }[] }>(`/api/audits/${audit!.id}/suggest`, { issueIds: ids.slice(k, k + 5) });
        setDrafts((d) => ({ ...d, ...Object.fromEntries(r.suggestions.filter((x) => x.value).map((x) => [x.issueId, x.value!])) }));
        const bad = r.suggestions.find((x) => x.error); if (bad) setMsg({ ok: false, text: bad.error! });
      }
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy("");
  };
  const ready = [...sel].filter((id) => drafts[id]?.trim() && drafts[id].length <= FIX_LIMIT[(open.find((i) => i.id === id)?.fixable ?? "title") as keyof typeof FIX_LIMIT]);
  const apply = async () => {
    setBusy("apply"); setMsg(null);
    try {
      const r = await api.post<{ results: { issueId: string; ok: boolean; error?: string }[] }>(`/api/audits/${audit!.id}/apply`, { fixes: ready.map((id) => ({ issueId: id, value: drafts[id] })) });
      const okIds = new Set(r.results.filter((x) => x.ok).map((x) => x.issueId)); const bad = r.results.filter((x) => !x.ok);
      setAudit((a) => a && a.report ? { ...a, report: { ...a.report, issues: a.report.issues.map((i) => (okIds.has(i.id) ? { ...i, resolved: true } : i)) } } : a);
      setSel((s) => new Set([...s].filter((id) => !okIds.has(id)))); setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !okIds.has(k))));
      setMsg(bad.length ? { ok: false, text: `${okIds.size} applied. ${bad.length} failed: ${bad[0].error}` } : { ok: true, text: `Applied ${okIds.size} change(s) to Ghost.` });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy("");
  };
  const link = (u: string) => (/^https?:\/\//.test(u) ? u : "#");
  return (
    <div className="modal" onClick={onClose}><div className="card gallery" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`SEO audit for ${site.name}`}>
      <h2>SEO audit — {site.name}</h2>
      <p className="muted small">Reads every public page of the site and lists what keeps it out of search. Nothing is changed until you apply fixes.</p>
      <div className="row wrap"><button className="primary" onClick={run} disabled={busy === "run" || audit?.status === "running"}>{audit?.status === "running" ? `Checking… ${audit.progress.done}/${audit.progress.total || "?"}` : audit ? "Run again" : "Run audit"}</button>
        {rep && <span className="muted small">{rep.summary.pages} pages checked · {new Date(audit!.created).toLocaleString()}</span>}</div>
      {audit?.status === "failed" && <p className="error">{audit.error}</p>}
      {rep && <>
        {rep.notes.map((n) => <p key={n} className="muted small">{n}</p>)}
        <div className="row wrap tabs" role="tablist">{(["all", "fix", "improve"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t === "all" ? `All (${open.length})` : t === "fix" ? `To fix (${open.filter((i) => i.severity === "fix").length})` : `To improve (${open.filter((i) => i.severity === "improve").length})`}</button>)}</div>
        {!rep.issues.length && <p className="okmsg">No problems found. 🎉</p>}
        <div className="row wrap">
          <button disabled={!fixableOpen.length} onClick={() => setSel(new Set(fixableOpen.map((i) => i.id)))}>Select all text fixes ({fixableOpen.length})</button>
          <button disabled={!sel.size || busy !== ""} onClick={suggest}>{busy === "suggest" ? "Drafting…" : `Draft ${sel.size || ""} suggestion${sel.size === 1 ? "" : "s"}`}</button>
          <button className="primary" disabled={!ready.length || busy !== ""} onClick={apply}>{busy === "apply" ? "Applying…" : `Apply ${ready.length} to Ghost`}</button></div>
        {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
        <ul className="issues">{shown.map((i) => {
          const lim = i.fixable && !isPostFix(i) ? FIX_LIMIT[i.fixable as keyof typeof FIX_LIMIT] : 0; const d = drafts[i.id];
          return (
            <li key={i.id} className={"issue " + i.severity + (i.resolved ? " done" : "")}>
              <div className="ihead">
                {i.fixable && !isPostFix(i) && !i.resolved && <input type="checkbox" aria-label={`Select ${CODE_LABEL[i.code] ?? i.code}`} checked={sel.has(i.id)} onChange={() => toggle(i.id)} />}
                <span className={"sev " + i.severity}>{i.resolved ? "Fixed" : i.severity === "fix" ? "To fix" : "To improve"}</span>
                <b>{CODE_LABEL[i.code] ?? i.code}</b>
                {themeFor && !i.resolved && (i.code === "h1_missing" || i.code === "h1_multiple") && <button className="link small" onClick={async () => { try { const r = await api.post<{ notes: string[] }>(`/api/audits/${audit!.id}/heading-fix`, { issueId: i.id }); setAudit((a) => a && a.report ? { ...a, report: { ...a.report, issues: a.report.issues.map((x) => (x.id === i.id ? { ...x, resolved: true } : x)) } } : a); setMsg({ ok: true, text: `${r.notes.join("; ")}. It goes live the next time you deploy “${themeFor.name}”.` }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } }}>Fix in theme</button>}
                {themeFor && !i.resolved && EDITOR_PAGES.includes(i.type) && <button className="link small" onClick={() => onOpen(themeFor.id, { page: i.type, find: ["placeholder_link", "img_alt_missing", "h1_multiple", "h1_missing"].includes(i.code) ? (i.code as Focus["find"]) : undefined })}>Show in editor</button>}
                <a className="muted small" href={link(i.url)} target="_blank" rel="noopener noreferrer">{(() => { try { return new URL(i.url).pathname; } catch { return i.url; } })()}</a>
              </div>
              <p className="small">{i.message}</p>
              {i.detail && i.fixable && !isPostFix(i) && <p className="muted small">Now: “{i.detail}”</p>}
              {isPostFix(i) && !i.resolved && <PostFix auditId={audit!.id} issue={i} onDone={() => setAudit((a) => a && a.report ? { ...a, report: { ...a.report, issues: a.report.issues.map((x) => (x.id === i.id ? { ...x, resolved: true } : x)) } } : a)} />}
              {d !== undefined && !i.resolved && <label className="small">{i.fixable === "og_image" ? "Sharing image address" : i.fixable === "redirect" ? "Send visitors to (kept in your theme, live on the next deploy)" : "Suggested text"}{i.fixable === "og_image" && /^https?:\/\//.test(d) && <img className="ogprev" src={d} alt="" />}<input value={d} onChange={(e) => setDrafts({ ...drafts, [i.id]: e.target.value })} /><span className={d.length > lim ? "error" : "muted"}>{d.length}/{lim}</span></label>}
            </li>); })}
        </ul></>}
      {missing.length > 0 && <><h3>Pages and files visitors couldn't find</h3><p className="muted small">Reported by your theme's 404 page, and by pages whose pictures or files are missing. Most-requested first.</p>
        <ul className="missing">{missing.slice(0, 15).map((m) => <li key={m.path}><code>{m.path}</code><span className="muted small">{m.count}× {m.kind === "asset" ? `· missing picture or file${m.page ? ` used on ${m.page}` : ""}` : m.referrer ? `· from ${m.referrer}` : ""}</span>
          {themeFor && <button className="link small" onClick={() => redirectMissing(m.path)}>Redirect…</button>}
          <button className="link small" onClick={async () => { await api.del(`/api/sites/${site.id}/missing?path=${encodeURIComponent(m.path)}`); setMissing((l) => l.filter((x) => x.path !== m.path)); }}>Dismiss</button></li>)}</ul>
        {mmsg && <p className="small" role="status">{mmsg}</p>}</>}
      <div className="row" style={{ marginTop: ".75rem" }}><button onClick={onClose}>Close</button></div>
    </div></div>
  );
}

/** Fix a post's own content in Ghost: image descriptions (AI can draft them) or heading levels. Nothing is written until Apply. */
function PostFix({ auditId, issue, onDone }: { auditId: string; issue: AIssue; onDone: () => void }) {
  const [plan, setPlan] = useState<{ kind: "alt"; images: string[] } | { kind: "heading"; changes: { text: string; from: string; to: string }[] } | null>(null);
  const [alts, setAlts] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(""); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const call = async <T,>(what: string, fn: () => Promise<T>): Promise<T | undefined> => { setBusy(what); setMsg(null); try { return await fn(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(""); } };
  const base = `/api/audits/${auditId}/post-fix`;
  const review = async () => { const r = await call("plan", () => api.post<any>(`${base}/plan`, { issueId: issue.id })); if (r) setPlan(r); };
  const describe = async () => {
    if (plan?.kind !== "alt") return; const r = await call("describe", () => api.post<{ suggestions: { src: string; value?: string; error?: string }[] }>(`${base}/suggest-alt`, { issueId: issue.id, srcs: plan.images.slice(0, 10) })); if (!r) return;
    setAlts((a) => ({ ...a, ...Object.fromEntries(r.suggestions.filter((x) => x.value).map((x) => [x.src, x.value!])) })); const bad = r.suggestions.find((x) => x.error); if (bad) setMsg({ ok: false, text: bad.error! });
  };
  const ready = plan?.kind === "alt" ? plan.images.filter((u) => alts[u]?.trim()) : [];
  const apply = async () => { const r = await call("apply", () => api.post<{ changed: number }>(`${base}/apply`, issue.fixable === "post_alt" ? { issueId: issue.id, alts: ready.map((src) => ({ src, alt: alts[src] })) } : { issueId: issue.id })); if (r) { setMsg({ ok: true, text: `Updated ${r.changed} item(s) in the post.` }); onDone(); } };
  return (
    <div className="postfix">
      {!plan && <button className="link small" disabled={busy !== ""} onClick={review}>{busy === "plan" ? "Reading the post…" : issue.fixable === "post_alt" ? "Describe these pictures…" : "Review heading fix…"}</button>}
      {plan?.kind === "heading" && <><ul className="small">{plan.changes.map((c, k) => <li key={k}>{c.from} → {c.to}: “{c.text}”</li>)}</ul><button className="primary small" disabled={busy !== ""} onClick={apply}>{busy === "apply" ? "Applying…" : "Apply to post in Ghost"}</button></>}
      {plan?.kind === "alt" && <>
        <ul className="small">{plan.images.map((u) => <li key={u}><code title={u}>{u.split("/").pop()}</code><input aria-label={`Description for ${u.split("/").pop()}`} value={alts[u] ?? ""} maxLength={250} placeholder="Describe the picture" onChange={(e) => setAlts({ ...alts, [u]: e.target.value })} /></li>)}</ul>
        <div className="row"><button disabled={busy !== ""} onClick={describe}>{busy === "describe" ? "Looking…" : "Describe with AI"}</button><button className="primary" disabled={!ready.length || busy !== ""} onClick={apply}>{busy === "apply" ? "Applying…" : `Apply ${ready.length} to post in Ghost`}</button></div></>}
      {msg && <p className={msg.ok ? "okmsg small" : "error small"} role="status">{msg.text}</p>}
    </div>);
}

function AccountModal({ me, onClose, onDeleted }: { me: Me; onClose: () => void; onDeleted: () => void }) {
  const [pw, setPw] = useState({ current: "", next: "" }); const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [del, setDel] = useState({ password: "", confirm: "" }); const [delErr, setDelErr] = useState("");
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Account">
      <h2>Account</h2>
      <h3>Change password</h3>
      <form onSubmit={async (e) => { e.preventDefault(); setPwMsg(null); try { await api.post("/api/auth/password", pw); setPw({ current: "", next: "" }); setPwMsg({ ok: true, text: "Password changed. Other sessions were signed out." }); } catch (x) { setPwMsg({ ok: false, text: (x as Error).message }); } }}>
        <label>Current password<input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></label>
        <label>New password (10+ characters)<input type="password" autoComplete="new-password" minLength={10} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required /></label>
        <button className="primary">Change password</button>
      </form>
      {pwMsg && <p className={pwMsg.ok ? "okmsg" : "error"} role="status">{pwMsg.text}</p>}
      <h3>{me.role === "owner" ? "Erase everything" : "Delete my account"}</h3>
      <p className="muted small">{me.role === "owner" ? "Permanently erases every account, theme, saved section, uploaded image, Ghost connection, API token and the AI settings from this server. Your Ghost sites are not touched. This cannot be undone. To remove only your own account, make someone else an owner first and delete yours under Admin." : "Removes your account, sessions, passkeys and API tokens. Themes you created stay. Your history stays in the audit log."}</p>
      <form onSubmit={async (e) => { e.preventDefault(); setDelErr(""); try { await api.post(me.role === "owner" ? "/api/account/erase" : "/api/account/delete", del); onDeleted(); } catch (x) { setDelErr((x as Error).message); } }}>
        <label>Password<input type="password" autoComplete="current-password" value={del.password} onChange={(e) => setDel({ ...del, password: e.target.value })} required /></label>
        <label>Type DELETE to confirm<input value={del.confirm} onChange={(e) => setDel({ ...del, confirm: e.target.value })} autoComplete="off" required /></label>
        <button className="danger" disabled={del.confirm !== "DELETE" || !del.password}>{me.role === "owner" ? "Erase my account and all data" : "Delete my account"}</button>
      </form>
      {delErr && <p className="error" role="status">{delErr}</p>}
      <div className="row" style={{ marginTop: "1rem" }}><button onClick={onClose}>Close</button></div>
    </div></div>
  );
}

type Integ = { unsplash: boolean; pexels: boolean; logodevPublishable: boolean; logodevSecret: boolean };
const INTEG_FIELDS: { key: keyof Integ; label: string; test?: string; help: string }[] = [
  { key: "unsplash", label: "Unsplash access key", test: "unsplash", help: "From unsplash.com/developers → your app → Access Key." },
  { key: "pexels", label: "Pexels API key", test: "pexels", help: "From pexels.com/api." },
  { key: "logodevPublishable", label: "Logo.dev publishable key", help: "Starts with pk_. Shows logos, including for a pasted website address." },
  { key: "logodevSecret", label: "Logo.dev secret key", test: "logodev", help: "Starts with sk_. Needed to search by company name." },
];
function IntegrationsModal({ onClose }: { onClose: () => void }) {
  const [st, setSt] = useState<Integ | null>(null); const [vals, setVals] = useState<Record<string, string>>({}); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState("");
  useEffect(() => { api.get<Integ>("/api/integrations").then(setSt).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  const save = async (patch: Record<string, string | null>, ok: string) => { setBusy("save"); setMsg(null); try { setSt(await api.put<Integ>("/api/integrations", patch)); setVals({}); setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(""); };
  const entered = Object.fromEntries(Object.entries(vals).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
  const test = async (name: string) => { setBusy(name); setMsg(null); try { await api.post(`/api/integrations/${name}/test`); setMsg({ ok: true, text: `${name === "logodev" ? "Logo.dev" : name[0].toUpperCase() + name.slice(1)} key works.` }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(""); };
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Integrations">
      <h2>Integrations</h2>
      <p className="muted small">API keys for the image library. They are encrypted on this server and never shown again. Without them, you can still upload your own pictures and use your Ghost site's images.</p>
      {st && <form onSubmit={(e) => { e.preventDefault(); if (Object.keys(entered).length) void save(entered, "Saved."); }}>
        {INTEG_FIELDS.map((f) => (
          <label key={f.key}>{f.label} {st[f.key] ? <span className="okmsg small">● saved</span> : <span className="muted small">not set</span>}
            <span className="row"><input type="password" autoComplete="off" value={vals[f.key] ?? ""} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} placeholder={st[f.key] ? "Saved — type to replace" : "Paste key"} />
              {f.test && <button type="button" disabled={!st[f.key] || !!busy} onClick={() => test(f.test!)}>{busy === f.test ? "…" : "Test"}</button>}
              {st[f.key] && <button type="button" className="danger" disabled={!!busy} onClick={() => save({ [f.key]: null }, "Removed.")}>Remove</button>}</span>
            <span className="muted small">{f.help}</span></label>))}
        <div className="row"><button className="primary" disabled={!Object.keys(entered).length || !!busy}>Save keys</button><button type="button" onClick={onClose}>Close</button></div>
      </form>}
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
    </div></div>
  );
}
