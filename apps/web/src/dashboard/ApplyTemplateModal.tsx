import { useState } from "react";
import { api, type Site } from "../api.ts";
import type { Template, Theme } from "../App.tsx";
import { Modal, Button } from "../ui/index.ts";

/** Give a site its own copy of a template (one of the user's templates, or a built-in starter). The template itself is never changed. */
export function ApplyTemplateModal({ site, sites, templates, starters, pick, onClose, onDone }: { site?: Site; sites: Site[]; templates: Theme[]; starters: Template[]; pick?: string; onClose: () => void; onDone: (themeId: string) => void }) {
  const [siteId, setSiteId] = useState(site?.id ?? sites[0]?.id ?? ""); const [choice, setChoice] = useState(pick ? `t:${pick}` : templates[0] ? `t:${templates[0].id}` : `s:${starters[0]?.id ?? "starter"}`);
  const label = choice.startsWith("t:") ? templates.find((t) => t.id === choice.slice(2))?.name ?? "" : starters.find((s) => s.id === choice.slice(2))?.name ?? "";
  const [name, setName] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const nm = (name.trim() || label).slice(0, 80);
      const r = choice.startsWith("t:") ? await api.post<{ id: string }>(`/api/themes/${choice.slice(2)}/apply`, { siteId, name: nm }) : await api.post<{ id: string }>("/api/themes", { name: nm, siteId, template: choice.slice(2) });
      onDone(r.id);
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  };
  return (
    <Modal label="Apply a template to a site" onClose={onClose} size="sm">
      <h2>Apply a template{site ? ` to ${site.name}` : ""}</h2>
      <p className="muted small">The site gets its own copy. The template is not changed, and changes to either one do not affect the other. Nothing is deployed until you deploy.</p>
      <form className="stack" onSubmit={go}>
        {!site && <label>Site<select value={siteId} onChange={(e) => setSiteId(e.target.value)}>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        <label>Template<select value={choice} onChange={(e) => setChoice(e.target.value)}>
          {templates.length > 0 && <optgroup label="My templates">{templates.map((t) => <option key={t.id} value={`t:${t.id}`}>{t.name}</option>)}</optgroup>}
          <optgroup label="Starters">{starters.map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name}</option>)}</optgroup>
        </select></label>
        <label>Name of the site’s theme<input value={name} placeholder={label} onChange={(e) => setName(e.target.value)} /></label>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="row"><Button variant="primary" type="submit" disabled={busy || !siteId}>{busy ? "Applying…" : "Apply template"}</Button><Button type="button" onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}
