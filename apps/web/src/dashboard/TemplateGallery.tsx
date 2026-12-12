import type { Template } from "../App.tsx";
import { type Site } from "../api.ts";
import { useState } from "react";
import { Modal, Button } from "../ui/index.ts";

export function TemplateGallery({ templates, sites, onClose, onCreate }: { templates: Template[]; sites: Site[]; onClose: () => void; onCreate: (name: string, siteId: string, template: string) => Promise<void> }) {
  const [pick, setPick] = useState("starter"); const [name, setName] = useState(""); const [siteId, setSiteId] = useState(""); const [busy, setBusy] = useState(false);
  const chosen = templates.find((t) => t.id === pick);
  return (
    <Modal label="Choose a starting point" onClose={onClose} size="lg">
      <h2>Choose a starting point</h2>
      <p className="muted small">Every starter is a complete, fully editable theme. Pick Blank to build from scratch.</p>
      <div className="tpls">{templates.map((t) => (
        <button key={t.id} className={"tpl" + (t.id === pick ? " on" : "")} aria-pressed={t.id === pick} onClick={() => setPick(t.id)}>
          <span className="thumb" aria-hidden="true">{t.id === "blank" ? <span className="blank">Blank</span> : <iframe title={`${t.name} preview`} tabIndex={-1} loading="lazy" sandbox="allow-same-origin" src={`/api/templates/${t.id}/preview/home`} />}</span>
          <b>{t.name}</b><span className="muted small">{t.description}</span><span className="tags">{t.tags.map((x) => <i key={x}>{x}</i>)}</span>
        </button>))}</div>
      <form className="row create" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onCreate(name, siteId, pick); setBusy(false); }}>
        <input placeholder="Theme name" aria-label="Theme name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        <select aria-label="Site" value={siteId} onChange={(e) => setSiteId(e.target.value)}><option value="">No site: a reusable template</option>{sites.map((s) => <option key={s.id} value={s.id}>For {s.name}</option>)}</select>
        <Button variant="primary" type="submit" disabled={busy || !name.trim()}>{busy ? "Creating…" : `Create ${siteId ? "theme" : "template"} from ${chosen?.name ?? "starter"}`}</Button>
        <Button type="button" onClick={onClose}>Cancel</Button>
      </form>
    </Modal>
  );
}
