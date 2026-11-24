import { type Site, api } from "../api.ts";
import { useState, useEffect } from "react";
import { Modal, Button } from "../ui/index.ts";

type SiteTheme = { name: string; active: boolean; importable: boolean; reason?: string };
/** Themes installed on the Ghost site, and a way to bring one back as an editable copy (second editor, recovery). */
export function SiteThemesModal({ site, onOpen, onClose }: { site: Site; onOpen: (id: string, msg: string) => void; onClose: () => void }) {
  const [list, setList] = useState<SiteTheme[] | null>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState("");
  useEffect(() => { api.get<{ themes: SiteTheme[] }>(`/api/sites/${site.id}/themes`).then((r) => setList(r.themes)).catch((x) => { setErr((x as Error).message); setList([]); }); }, [site.id]);
  const doImport = async (name: string) => {
    setErr(""); setBusy(name);
    try { const r = await api.post<{ theme: { id: string }; warnings: string[] }>(`/api/sites/${site.id}/themes/import`, { name }); onOpen(r.theme.id, r.warnings.length ? `Imported with notes: ${r.warnings.join(" ")}` : "Imported as a new theme"); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(""); }
  };
  return (
    <Modal label={`Themes on ${site.name}`} onClose={onClose}>
      <h2>Themes on {site.name}</h2>
      <p className="muted small">Bring a theme built by Vestment back as a new, editable copy linked to this site: its sections, design settings and pictures (never credentials). Nothing on the site is changed. Themes deployed by an older editor have no manifest; deploy them once from the editor that built them, then import.</p>
      {list === null && <p className="muted" role="status">Reading the site’s themes…</p>}
      {list && list.length === 0 && !err && <p className="muted">No themes of your own are installed on this site.</p>}
      {list && list.length > 0 && <ul className="stack" aria-label="Installed themes">{list.map((t) => (
        <li key={t.name} className="row"><span><b>{t.name}</b>{t.active && <span className="badge"> active</span>}<br /><span className="muted small">{t.importable ? "Can be imported" : t.reason ?? "Cannot be imported"}</span></span>
          <Button variant="primary" disabled={!t.importable || !!busy} onClick={() => doImport(t.name)}>{busy === t.name ? "Importing…" : "Import"}</Button></li>))}</ul>}
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row"><Button type="button" onClick={onClose}>Close</Button></div>
    </Modal>
  );
}

export function SiteEditModal({ site, onClose, onSaved }: { site: Site; onClose: () => void; onSaved: (msg: string) => Promise<void> }) {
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
    <Modal label={`Edit ${site.name}`} onClose={onClose}>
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
        <div className="row"><Button variant="primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save & test"}</Button><Button type="button" onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}
