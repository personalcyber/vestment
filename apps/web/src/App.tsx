import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, confirmDialog, promptDialog, Toast, useToast, Tabs, Banner, Button, EmptyState, Loading, MenuList } from "./ui/index.ts";
import { Logo, LegalFooter, ThemePicker } from "./Logo.tsx";
import { api, setReauthHandler, type Me, type Site } from "./api.ts";
import { SiteAccess } from "./Admin.tsx";
import { Auth, ReauthDialog } from "./Login.tsx";
import { Security } from "./Security.tsx";
import { Editor } from "./Editor.tsx";
import { ContentEditor } from "./Content.tsx";
import { AccountModal } from "./dashboard/AccountModal.tsx";
import { AuditModal } from "./dashboard/AuditModal.tsx";
import { SiteThemesModal, SiteEditModal } from "./dashboard/SiteModals.tsx";
import { CopyContentModal } from "./dashboard/CopyContentModal.tsx";
import { SpeedModal } from "./dashboard/SpeedModal.tsx";
import { WorkspacePage, readWorkspace, goWorkspace, type WorkspaceId } from "./dashboard/WorkspacePage.tsx";
import { PostCreatorPage } from "./dashboard/PostCreatorPage.tsx";
import { TemplateGallery } from "./dashboard/TemplateGallery.tsx";


export type Focus = { page: string; find?: "placeholder_link" | "img_alt_missing" | "h1_multiple" | "h1_missing" };
export type Theme = { id: string; siteId: string | null; name: string; updated: number; favorite: boolean; lastDeploy: { status: string; at: number } | null; liveOn: { id: string; name: string }[] };
export type Template = { id: string; name: string; description: string; tags: string[] };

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
  if (state === "loading") view = <div className="center"><Loading /></div>;
  else if (state === "setup" || state === "login") view = <Auth mode={state} onDone={check} invite={invite} />;
  else if (me?.needsEnrolment) view = <div className="center"><div className="card wide"><h2>Set up two-step verification</h2><p>Your administrator requires an authenticator app or a passkey before you can continue. Set one up below, then continue.</p>
      <div className="row"><Button variant="primary" onClick={check}>I have set one up — continue</Button><Button onClick={logout}>Sign out</Button></div></div><Security me={me} onClose={check} /></div>;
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
  const [secOpen, setSecOpen] = useState(false); const [accessSite, setAccessSite] = useState<Site | null>(null);
  const [themes, setThemes] = useState<Theme[]>([]); const [sites, setSites] = useState<Site[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]); const [gallery, setGallery] = useState(false); const [acctOpen, setAcctOpen] = useState(false); const [copySite, setCopySite] = useState<Site | null>(null); const [bulkSite, setBulkSite] = useState<Site | null>(null); const [speedSite, setSpeedSite] = useState<Site | null>(null); const [editSite, setEditSite] = useState<Site | null>(null); const [themesSite, setThemesSite] = useState<Site | null>(null); const [auditSite, setAuditSite] = useState<Site | null>(null);
  const [q, setQ] = useState(""); const [sort, setSort] = useState<"updated" | "name">("updated");
  const [site, setSite] = useState({ name: "", ghostUrl: "", adminKey: "", staffToken: "" });
  const toast = useToast();
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => { setThemes(await api.get("/api/themes")); setSites(await api.get("/api/sites")); setTemplates(await api.get("/api/templates")); setLoaded(true); }, []);
  useEffect(() => { void load(); }, [load]);

  const createTheme = async (name: string, siteId: string, template: string) => { try { const t = await api.post<{ id: string }>("/api/themes", { name, siteId: siteId || undefined, template }); onOpen(t.id); } catch (x) { toast.err(x); } };
  const addSite = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/sites", { ...site, staffToken: site.staffToken || undefined }); setSite({ name: "", ghostUrl: "", adminKey: "", staffToken: "" }); toast.ok("Site connected"); await load(); } catch (x) { toast.err(x); }
  };
  const switchTheme = async (s: Site, themeId: string) => {
    const t = themes.find((x) => x.id === themeId); if (!t || t.siteId === s.id) { if (t) { try { await api.patch(`/api/themes/${t.id}`, { siteId: s.id }); await load(); } catch (e) { toast.err(e); } } return; }
    const from = t.siteId ? sites.find((x) => x.id === t.siteId)?.name : "";
    if (from && !(await confirmDialog({ message: `Move “${t.name}” from ${from} to ${s.name}? It will deploy to ${s.name} from now on. Nothing on either Ghost site changes until you deploy.`, confirmLabel: "Move theme" }))) return;
    try { await api.patch(`/api/themes/${t.id}`, { siteId: s.id }); toast.ok(`“${t.name}” is now linked to ${s.name}`); await load(); } catch (e) { toast.err(e); }
  };
  const [siteState, setSiteState] = useState<Record<string, { ok: boolean; text: string; at: number } | "busy">>({});
  const test = async (id: string) => { setSiteState((m) => ({ ...m, [id]: "busy" })); try { const r = await api.post<{ title: string; staff: { ok: boolean; message: string } | null }>(`/api/sites/${id}/test`); if (r.staff && !r.staff.ok) { toast.err(new Error(`Connected to “${r.title}”, but ${r.staff.message}`)); setSiteState((m) => ({ ...m, [id]: { ok: false, text: r.staff!.message, at: Date.now() } })); } else { toast.ok(`Connected to “${r.title}”${r.staff ? `. ${r.staff.message}` : ""}`); setSiteState((m) => ({ ...m, [id]: { ok: true, text: "Connected", at: Date.now() } })); } } catch (x) { toast.err(x); setSiteState((m) => ({ ...m, [id]: { ok: false, text: (x as Error).message, at: Date.now() } })); } };

  const renameTheme = async (t: Theme) => { const n = (await promptDialog({ message: "Rename theme", defaultValue: t.name, confirmLabel: "Rename" }))?.trim().slice(0, 80); if (n && n !== t.name) { try { await api.post(`/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: n }] }); toast.ok("Renamed"); await load(); } catch (e) { toast.err(e); } } };
  const deleteTheme = async (t: Theme) => { if (await confirmDialog({ message: `Delete “${t.name}”?`, confirmLabel: "Delete", danger: true })) { await api.del(`/api/themes/${t.id}`); await load(); } };
  const [filter, setFilter] = useState<"all" | "live" | "drafts" | "favs">("all");
  const [nav, setNav] = useState<"themes" | "sites">("themes");
  const [connectOpen, setConnectOpen] = useState(false);
  // The workspace settings (AI, notifications, integrations, admin) are pages on the same hash scheme as an open theme: #/workspace/<id>.
  const [ws, setWs] = useState<WorkspaceId | null>(readWorkspace);
  useEffect(() => { const h = () => setWs(readWorkspace()); addEventListener("hashchange", h); return () => removeEventListener("hashchange", h); }, []);
  // Writing a new post is a page too: #/site/<id>/new-post.
  const readPost = () => /^#\/site\/([\w-]+)\/new-post$/.exec(location.hash)?.[1] ?? null;
  const [postId, setPostId] = useState<string | null>(readPost);
  useEffect(() => { const h = () => setPostId(readPost()); addEventListener("hashchange", h); return () => removeEventListener("hashchange", h); }, []);
  const backToSites = () => { location.hash = ""; setPostId(null); setNav("sites"); setTimeout(() => document.getElementById("dash-sites")?.scrollIntoView({ block: "start" }), 0); };
  const goTo = (id: "themes" | "sites") => { setNav(id); if (ws || postId) { location.hash = ""; setWs(null); setPostId(null); setTimeout(() => document.getElementById(`dash-${id}`)?.scrollIntoView({ block: "start" }), 0); return; } document.getElementById(`dash-${id}`)?.scrollIntoView({ block: "start" }); };
  const manageSites = sites.filter((x) => me.sites.some((m) => m.siteId === x.id && m.role === "manager")).map((x) => ({ id: x.id, name: x.name }));

  const shown = themes.filter((t) => t.name.toLowerCase().includes(q.toLowerCase()))
    .filter((t) => filter === "all" || (filter === "live" ? t.liveOn.length > 0 : filter === "drafts" ? t.liveOn.length === 0 : t.favorite))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (sort === "name" ? a.name.localeCompare(b.name) : b.updated - a.updated));
  const thumb = (t: Theme, cls: string) => <span className={cls} aria-hidden="true"><iframe title={`${t.name} thumbnail`} tabIndex={-1} loading="lazy" sandbox="allow-same-origin" src={`/api/themes/${t.id}/preview/home?thumb=1&v=${t.updated}`} /></span>;
  return (
    <div className="page dash">
      <aside className="rail" aria-label="Dashboard navigation">
        <h1 className="railbrand"><Logo size={30} />Vestment</h1>
        <nav aria-label="Main" className="railnav">
          <Button variant="ghost" aria-current={!ws && !postId && nav === "themes" ? "true" : undefined} onClick={() => goTo("themes")}>Themes</Button>
          <Button variant="ghost" aria-current={!ws && (postId || nav === "sites") ? "true" : undefined} onClick={() => goTo("sites")}>Sites</Button>
        </nav>
        <nav aria-labelledby="rail-ws" className="railnav">
          <span id="rail-ws" className="railhead small muted">Workspace</span>
          <Button variant="ghost" aria-current={ws === "ai" ? "page" : undefined} onClick={() => goWorkspace("ai")}>AI &amp; agents</Button>
          <Button variant="ghost" aria-current={ws === "notifications" ? "page" : undefined} onClick={() => goWorkspace("notifications")}>Notifications</Button>
          {me.perms.includes("admin.settings") && <Button variant="ghost" aria-current={ws === "integrations" ? "page" : undefined} onClick={() => goWorkspace("integrations")}>Integrations</Button>}
          {isAdmin && <Button variant="ghost" aria-current={ws === "admin" ? "page" : undefined} onClick={() => goWorkspace("admin")}>Admin</Button>}
        </nav>
        <div className="railfoot"><ThemePicker /><MoreMenu label={`Account menu for ${me.username}`} trigger={<>{me.username === me.role ? me.role : `${me.username} · ${me.role}`} ▾</>} items={[
          { label: "Account", run: () => setAcctOpen(true) }, { label: "Security", run: () => setSecOpen(true) }, { label: "Sign out", run: onLogout },
        ]} /></div>
      </aside>
      <div className="dmain">
      {secOpen && <Security me={me} onClose={() => setSecOpen(false)} />}
      {accessSite && <SiteAccess site={accessSite} onClose={() => setAccessSite(null)} />}
      {acctOpen && <AccountModal me={me} onClose={() => setAcctOpen(false)} onDeleted={() => location.replace(location.pathname)} />}
      {auditSite && <AuditModal site={auditSite} themes={themes} onOpen={onOpen} onClose={() => setAuditSite(null)} />}
      {themesSite && <SiteThemesModal site={themesSite} onOpen={(id, msg) => { setThemesSite(null); toast.ok(msg); onOpen(id); }} onClose={() => setThemesSite(null)} />}
      {editSite && <SiteEditModal site={editSite} onClose={() => setEditSite(null)} onSaved={async (msg) => { setEditSite(null); toast.ok(msg); await load(); }} />}
      {bulkSite && <ContentEditor site={bulkSite} onClose={() => setBulkSite(null)} />}
      {copySite && <CopyContentModal site={copySite} sites={sites} onClose={() => setCopySite(null)} />}
      {speedSite && <SpeedModal site={speedSite} onClose={() => setSpeedSite(null)} />}
      <Toast msg={toast.msg} />
      {notice && <Banner tone="warn" role="status" data-testid="accounts-notice" action={<Button onClick={dismissNotice}>Got it</Button>}><b>Accounts are now supported.</b> You can invite people, give each one access to the sites they need, and turn on two-step verification or passkeys. Your API token still works. Look under <b>Admin</b> in the sidebar and <b>Security</b> in the account menu.</Banner>}

      {ws ? <WorkspacePage id={ws} me={me} manageSites={manageSites} /> : postId ? (() => { const ps = sites.find((x) => x.id === postId); return !ps ? (loaded ? <Banner tone="warn" role="status">This site is not available to your account. <Button onClick={backToSites}>Back to sites</Button></Banner> : <Loading />) : siteRole(ps.id) !== "manager" ? <Banner tone="warn" role="status">Only a manager of {ps.name} can write a post for it. <Button onClick={backToSites}>Back to sites</Button></Banner> : <PostCreatorPage site={ps} onClose={backToSites} />; })() : <>
      <section id="dash-sites" className="dsec" aria-labelledby="sites-h">
        <div className="dsechead"><h2 id="sites-h" className="siteshead">Your sites{sites.length > 0 && <span className="count" aria-label={`${sites.length} connected`}>{sites.length}</span>}</h2>
          {canCreateSite && sites.length > 0 && <Button aria-expanded={connectOpen} onClick={() => setConnectOpen(!connectOpen)}>+ Connect a site</Button>}</div>
        {canCreateSite && (connectOpen || !sites.length) && <form onSubmit={addSite} className="card stack connectform" aria-label="Connect a site">
          <input placeholder="Name" aria-label="Site name" value={site.name} onChange={(e) => setSite({ ...site, name: e.target.value })} required />
          <input placeholder="https://your-site.ghost.io" aria-label="Ghost address" value={site.ghostUrl} onChange={(e) => setSite({ ...site, ghostUrl: e.target.value })} required />
          <input placeholder="Admin API key (id:secret)" aria-label="Admin API key" type="password" autoComplete="off" value={site.adminKey} onChange={(e) => setSite({ ...site, adminKey: e.target.value })} required />
          <input placeholder="Staff token (optional)" aria-label="Staff token" type="password" autoComplete="off" value={site.staffToken} onChange={(e) => setSite({ ...site, staffToken: e.target.value })} />
          <div className="row"><Button variant="primary" type="submit">Connect site</Button>{sites.length > 0 && <Button onClick={() => setConnectOpen(false)}>Cancel</Button>}</div>
          <p className="muted small">Keys are encrypted at rest and never shown again.</p>
        </form>}
        <ul className="sitelist">{sites.map((s) => { const role = siteRole(s.id); const mine = themes.filter((t) => t.siteId === s.id); const live = themes.find((t) => t.liveOn.some((x) => x.id === s.id)); let host = s.ghostUrl; try { host = new URL(s.ghostUrl).host; } catch { /* keep as typed */ }
          const cur = (live && mine.includes(live) ? live : undefined) ?? [...mine].sort((a, b) => b.updated - a.updated)[0]; const shot = live ?? cur; const st = siteState[s.id];
          return (
          <li key={s.id} className="sitecard siteband">
            <div className="siteshot">{shot ? thumb(shot, "sitethumb") : <span className="sitethumb empty" aria-hidden="true">{(s.name.trim()[0] ?? "?").toUpperCase()}</span>}{live && <span className="livebadge">Live</span>}</div>
            <div className="sitebody">
              <div className="sitehead"><span className="sitenames"><b className="sitetitle" title={s.name}>{s.name}</b>
                <span className="sitelinks small"><a className="siteurl" href={s.ghostUrl} target="_blank" rel="noreferrer noopener" title={`Open ${s.ghostUrl}`}>{host} ↗</a>{role && role !== "viewer" && <a className="siteurl" href={`${s.ghostUrl.replace(/\/+$/, "")}/ghost/`} target="_blank" rel="noreferrer noopener" title="Open Ghost admin in a new tab">Ghost admin ↗</a>}</span></span>{role && <span className={`rolebadge role-${role}`}>{role}</span>}</div>
              <dl className="sitestats">
                <div><dt className="small muted">Live theme</dt><dd className={live ? "live" : "muted"}>{live ? live.name : "Nothing deployed from here"}</dd></div>
                <div><dt className="small muted">Last deploy</dt><dd title={live?.lastDeploy ? new Date(live.lastDeploy.at).toLocaleString() : undefined}>{live?.lastDeploy ? new Date(live.lastDeploy.at).toLocaleDateString() : "Never"}</dd></div>
                <div><dt className="small muted">Themes linked</dt><dd>{mine.length}</dd></div>
                <div><dt className="small muted">Connection</dt><dd>{st === "busy" ? <span className="sitechip" role="status">Testing…</span> : st ? <span className={`sitechip ${st.ok ? "on" : "bad"}`} role="status" title={st.text}>{st.ok ? "✓ Connected" : "✕ " + st.text.slice(0, 60)} · {new Date(st.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span> : <span className="muted">Not tested yet</span>}</dd></div>
              </dl>
              {role !== "viewer" && themes.length > 0 && (() => { const ok = themes.filter((t) => siteRole(t.siteId) !== "viewer"); const otherSites = ok.filter((t) => t.siteId && t.siteId !== s.id), free = ok.filter((t) => !t.siteId);
                const opt = (t: Theme) => <option key={t.id} value={t.id}>{t.name}{t.liveOn.some((x) => x.id === s.id) ? " (live)" : ""}</option>;
                return <div className="siteswitch"><label className="small muted" htmlFor={`sw-${s.id}`}>Theme</label>
                  <select id={`sw-${s.id}`} value={cur?.id ?? ""} onChange={(e) => switchTheme(s, e.target.value)} aria-label={`Theme linked to ${s.name}`}>
                    {!cur && <option value="" disabled>Choose a theme…</option>}
                    {mine.length > 0 && <optgroup label="Linked to this site">{mine.map(opt)}</optgroup>}
                    {free.length > 0 && <optgroup label="Not linked to a site">{free.map(opt)}</optgroup>}
                    {otherSites.length > 0 && <optgroup label="Linked to another site (moves it here)">{otherSites.map((t) => <option key={t.id} value={t.id}>{t.name} — {sites.find((x) => x.id === t.siteId)?.name ?? "other site"}</option>)}</optgroup>}
                  </select>{cur && <Button variant="primary" onClick={() => onOpen(cur.id)} title="Open this theme in the editor">Open theme</Button>}</div>; })()}
              <div className="siteacts" role="group" aria-label={`Actions for ${s.name}`}>
                {role === "manager" && <div className="actgrp"><span className="small muted">Edit</span><span className="row"><Button onClick={() => { location.hash = `/site/${s.id}/new-post`; }}>New post</Button><Button onClick={() => setBulkSite(s)}>Bulk edit content</Button></span></div>}
                {role !== "viewer" && <div className="actgrp"><span className="small muted">Check</span><span className="row"><Button onClick={() => setAuditSite(s)}>SEO audit</Button><Button onClick={() => setSpeedSite(s)}>Speed test</Button></span></div>}
                {role === "manager" && <div className="actgrp"><span className="small muted">Manage</span><MoreMenu label={`More actions for ${s.name}`} items={[
                  { label: "Edit connection…", run: () => setEditSite(s) },
                  { label: "Themes on this site…", run: () => setThemesSite(s) },
                  { label: st === "busy" ? "Testing…" : "Test connection", run: () => test(s.id), disabled: st === "busy" },
                  { label: "Who has access…", run: () => setAccessSite(s) },
                  ...(sites.length > 1 ? [{ label: "Copy content in…", run: () => setCopySite(s) }] : []),
                  { label: "Remove site", danger: true, run: async () => { if (await confirmDialog({ message: `Remove “${s.name}” from Vestment? Its themes here are kept; the Ghost site itself is not touched.`, confirmLabel: "Remove site", danger: true })) { await api.del(`/api/sites/${s.id}`); await load(); } } },
                ]} /></div>}
              </div></div></li>); })}
          {!sites.length && <EmptyState as="li">{canCreateSite ? "Connect a Ghost site to deploy to it." : "No sites yet. Ask an admin to give you access to one."}</EmptyState>}
        </ul>
      </section>

      <section id="dash-themes" className="dsec" aria-labelledby="themes-h">
        <div className="dsechead"><h2 id="themes-h" className="siteshead">Themes{themes.length > 0 && <span className="count" aria-label={`${themes.length} themes`}>{themes.length}</span>}</h2>
          <span className="row"><input placeholder="Search themes" aria-label="Search themes" value={q} onChange={(e) => setQ(e.target.value)} /><select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as any)}><option value="updated">Recent</option><option value="name">Name</option></select></span></div>
        <Tabs variant="segmented" label="Filter themes" value={filter} onChange={setFilter} items={[{ id: "all", label: "All" }, { id: "live", label: "Live" }, { id: "drafts", label: "Drafts" }, { id: "favs", label: "★ Favourites" }]} />
        <ul className="themegrid">
          {shown.map((t) => { const canEdit = siteRole(t.siteId) !== "viewer"; const site = sites.find((s) => s.id === t.siteId);
            return (
            <li key={t.id} className="themerow gc">
              <div className="cardthumb"><button className="thumbbtn" aria-label={`Open ${t.name}`} tabIndex={-1} onClick={() => onOpen(t.id)}>{thumb(t, "dthumb gimg")}</button>
                {t.liveOn.length > 0 && <span className="livebadge">Live</span>}
                <button className={"heart" + (t.favorite ? " on" : "")} aria-label={t.favorite ? "Unfavorite" : "Favorite"} aria-pressed={t.favorite} onClick={async () => { await api.patch(`/api/themes/${t.id}`, { favorite: !t.favorite }); await load(); }}>{t.favorite ? "★" : "☆"}</button></div>
              <div className="gbody"><span className="thebody"><button className="link thename" title={t.name} onClick={() => onOpen(t.id)}>{t.name}</button>
                <span className="muted themeta">{t.liveOn.length ? <b className="live">● live on {t.liveOn.map((x) => x.name).join(", ")}</b> : site?.name ?? "no site"}{t.lastDeploy ? ` · ${t.lastDeploy.status.replace(/_/g, " ")} ${new Date(t.lastDeploy.at).toLocaleDateString()}` : ""}</span></span>
                {canEdit && <MoreMenu label={`Actions for ${t.name}`} trigger="⋯" items={[{ label: "Rename", run: () => renameTheme(t) }, { label: "Delete", danger: true, run: () => deleteTheme(t) }]} />}</div></li>); })}
          <li className="themerow gc gnew"><Button variant="primary" onClick={() => setGallery(true)}>+ New theme</Button></li>
        </ul>
        {!shown.length && <EmptyState>{themes.length ? "No themes match." : "No themes yet."}</EmptyState>}
      </section>
      </>}
      </div>
      {gallery && <TemplateGallery templates={templates} sites={sites} onClose={() => setGallery(false)} onCreate={createTheme} />}
    </div>
  );
}

/** Change a connected site's name, address, Admin API key or staff token. Keys are never shown again: a blank field keeps what is stored. */
type MenuItem = { label: string; run: () => void | Promise<void>; danger?: boolean; disabled?: boolean };
function MoreMenu({ label, items, trigger = "More ▾" }: { label: string; items: MenuItem[]; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false); const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);
  return (
    <span className="moremenu" ref={box}>
      <Button aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>{trigger}</Button>
      {open && <MenuList className="moremenu-list" label={label} onClose={() => setOpen(false)}>{items.map((i) => <li key={i.label} role="none"><button role="menuitem" className={i.danger ? "danger" : ""} disabled={i.disabled} onClick={() => { setOpen(false); void i.run(); }}>{i.label}</button></li>)}</MenuList>}
    </span>
  );
}