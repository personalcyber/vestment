import { type Site, api } from "../api.ts";
import { useState } from "react";
import { confirmDialog, Modal, Banner, Button } from "../ui/index.ts";

type CopyReport = { created: Record<string, number>; replaced: Record<string, number>; skipped: { kind: string; slug: string; reason: string }[]; images: { copied: number; failed: string[] }; notes: string[] };
/** Copy posts, pages and tags from another connected site into this one. */
export function CopyContentModal({ site, sites, onClose }: { site: Site; sites: Site[]; onClose: () => void }) {
  const others = sites.filter((x) => x.id !== site.id); const [from, setFrom] = useState(others[0]?.id ?? ""); const [o, setO] = useState({ posts: true, pages: true, tags: true, replaceExisting: false });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [rep, setRep] = useState<CopyReport | null>(null);
  const go = async () => { if (o.replaceExisting && !(await confirmDialog({ message: `Posts and pages on “${site.name}” that share an address with one being copied will be overwritten. Continue?`, confirmLabel: "Copy and overwrite", danger: true }))) return; setBusy(true); setErr(""); setRep(null); try { setRep(await api.post<CopyReport>(`/api/sites/${site.id}/copy-content`, { fromSiteId: from, ...o })); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const sum = (m: Record<string, number>) => Object.entries(m).map(([k, n]) => `${n} ${k}`).join(", ") || "nothing";
  return (
    <Modal label={`Copy content into ${site.name}`} onClose={onClose}>
      <h2>Copy content into {site.name}</h2>
      <p className="muted small">Copies from another connected site, including drafts, and uploads their pictures here. Nothing is deleted and no emails are sent.</p>
      <label>Copy from<select value={from} onChange={(e) => setFrom(e.target.value)}>{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <div className="row wrap">{(["posts", "pages", "tags"] as const).map((k) => <label key={k} className="inline"><input type="checkbox" checked={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.checked })} /> {k[0].toUpperCase() + k.slice(1)}</label>)}</div>
      <label className="inline"><input type="checkbox" checked={o.replaceExisting} onChange={(e) => setO({ ...o, replaceExisting: e.target.checked })} /> Replace posts and pages that already exist here (same address). Otherwise they are skipped.</label>
      {err && <p className="error">{err}</p>}
      {rep && <Banner tone="warn" role="status"><span><b>Done.</b> Created {sum(rep.created)}; replaced {sum(rep.replaced)}; {rep.images.copied} pictures copied; {rep.skipped.length} skipped.{rep.notes.map((n) => <span key={n} className="muted small"><br />{n}</span>)}
        {rep.skipped.length > 0 && <details><summary>Skipped</summary><ul>{rep.skipped.map((k) => <li key={k.kind + k.slug}>{k.kind} “{k.slug}”: {k.reason}</li>)}</ul></details>}</span></Banner>}
      <div className="row"><Button variant="primary" disabled={busy || !from || !(o.posts || o.pages || o.tags)} onClick={go}>{busy ? "Copying… this can take a minute" : "Copy"}</Button><Button onClick={onClose}>Close</Button></div>
    </Modal>
  );
}
