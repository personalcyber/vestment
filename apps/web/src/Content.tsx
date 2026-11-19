import { useEffect, useMemo, useRef, useState } from "react";
import { api, type Site } from "./api.ts";

type Item = { id: string; title: string; slug: string; status: string; visibility: string; featured: boolean; tags: { name: string; slug: string }[]; tiers: string[]; updated_at: string | null; url: string };
type Listing = { kind: "posts" | "pages"; items: Item[]; tags: { name: string; slug: string; count: number }[]; tiers: { id: string; name: string }[] };
type Row = { id: string; title: string; status?: string; missing?: boolean; changes: { field: string; from: string; to: string }[] };
type Preview = { summary: string; rows: Row[]; willChange: number; unchanged: number; missing: number };
type Report = { batchId: string | null; summary: string; changed: { id: string; title: string; fields: string[] }[]; unchanged: number; missing: string[]; failed: { id: string; title: string; error: string }[] };
type Batch = { id: string; kind: string; actor: string; created: number; summary: string; count: number; undone: boolean };
type Undone = { restored: number; skipped: { title: string; reason: string }[]; failed: { title: string; error: string }[] };
type TagMode = "add" | "remove" | "set";
const ACCESS = { public: "Public", members: "Members only", paid: "Paid members only", tiers: "Specific tiers" } as const;

/** A bulk editor for the live site's posts and pages: tags, access, published status and featured. Review first, apply, then undo if needed. */
export function ContentEditor({ site, onClose }: { site: Site; onClose: () => void }) {
  const [kind, setKind] = useState<"posts" | "pages">("posts"); const [data, setData] = useState<Listing | null>(null); const [err, setErr] = useState(""); const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<Set<string>>(new Set()); const last = useRef<string | null>(null);
  const [f, setF] = useState({ q: "", status: "", tag: "", access: "", featured: "" });
  const [tagMode, setTagMode] = useState<TagMode>("add"); const [tagList, setTagList] = useState<string[]>([]); const [tagText, setTagText] = useState("");
  const [access, setAccess] = useState<"" | keyof typeof ACCESS>(""); const [tierIds, setTierIds] = useState<string[]>([]); const [status, setStatus] = useState<"" | "published" | "draft">(""); const [featured, setFeatured] = useState<"" | "yes" | "no">("");
  const [preview, setPreview] = useState<Preview | null>(null); const [report, setReport] = useState<Report | null>(null); const [undone, setUndone] = useState<Undone | null>(null); const [busy, setBusy] = useState(false); const [history, setHistory] = useState<Batch[]>([]);

  const load = async (k = kind) => { setLoading(true); setErr(""); try { setData(await api.get<Listing>(`/api/sites/${site.id}/content?kind=${k}`)); } catch (e) { setErr((e as Error).message); } setLoading(false); };
  const loadHistory = () => api.get<Batch[]>(`/api/sites/${site.id}/content-bulk`).then(setHistory).catch(() => setHistory([]));
  useEffect(() => { setSel(new Set()); setPreview(null); void load(kind); void loadHistory(); }, [kind, site.id]);

  const shown = useMemo(() => (data?.items ?? []).filter((i) => {
    const q = f.q.trim().toLowerCase(); if (q && !`${i.title} ${i.slug}`.toLowerCase().includes(q)) return false;
    if (f.status && i.status !== f.status) return false; if (f.access && i.visibility !== f.access) return false;
    if (f.tag === "__none") { if (i.tags.length) return false; } else if (f.tag && !i.tags.some((t) => t.slug === f.tag)) return false;
    if (f.featured === "yes" && !i.featured) return false; if (f.featured === "no" && i.featured) return false; return true;
  }), [data, f]);
  const allShown = shown.length > 0 && shown.every((i) => sel.has(i.id)); const someShown = shown.some((i) => sel.has(i.id));
  const toggle = (id: string, shift: boolean) => { const n = new Set(sel); if (shift && last.current) { const a = shown.findIndex((i) => i.id === last.current), b = shown.findIndex((i) => i.id === id); if (a >= 0 && b >= 0) { const on = !sel.has(id); for (const i of shown.slice(Math.min(a, b), Math.max(a, b) + 1)) on ? n.add(i.id) : n.delete(i.id); setSel(n); last.current = id; return; } } n.has(id) ? n.delete(id) : n.add(id); last.current = id; setSel(n); };
  const addTags = (raw: string) => { const names = raw.split(",").map((x) => x.trim()).filter(Boolean); if (names.length) setTagList((l) => [...l, ...names.filter((n) => !l.some((x) => x.toLowerCase() === n.toLowerCase()))]); setTagText(""); };

  const changes = () => {
    const c: Record<string, unknown> = {}; const tl = tagText.trim() ? [...tagList, ...tagText.split(",").map((x) => x.trim()).filter(Boolean)] : tagList;
    if (tl.length) c.tags = { [tagMode]: tl };
    if (access) c.visibility = { value: access, ...(access === "tiers" ? { tierIds } : {}) }; if (status) c.status = status; if (featured) c.featured = featured === "yes"; return c;
  };
  const hasChange = Object.keys(changes()).length > 0 && !(access === "tiers" && tierIds.length === 0);
  const body = () => ({ kind, ids: [...sel], changes: changes() });
  const review = async () => { setBusy(true); setErr(""); setReport(null); setUndone(null); try { setPreview(await api.post<Preview>(`/api/sites/${site.id}/content-bulk/preview`, body())); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const apply = async () => { setBusy(true); setErr(""); try { const r = await api.post<Report>(`/api/sites/${site.id}/content-bulk`, body()); setReport(r); setPreview(null); setSel(new Set()); await load(); await loadHistory(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const undo = async (id: string) => { if (!confirm("Put back the tags, access, status and featured setting these posts had before that change? Anything edited since is left alone.")) return; setBusy(true); setErr(""); try { setUndone(await api.post<Undone>(`/api/sites/${site.id}/content-bulk/${id}/undo`)); setReport(null); await load(); await loadHistory(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const tierName = (id: string) => data?.tiers.find((t) => t.id === id)?.name ?? id;
  const accessText = (i: Item) => i.visibility === "tiers" ? `Tiers: ${i.tiers.map(tierName).join(", ") || "none"}` : ACCESS[i.visibility as keyof typeof ACCESS] ?? i.visibility;

  return (
    <div className="modal" onClick={onClose}><div className="card ce" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Bulk edit content on ${site.name}`}>
      <div className="ce-head"><h2>Content on {site.name}</h2>
        <div className="seg" role="tablist" aria-label="Kind">{(["posts", "pages"] as const).map((k) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}><span className="seg-t">{k === "posts" ? "Posts" : "Pages"}</span></button>)}</div>
        <button onClick={onClose}>Close</button></div>
      <p className="muted small">Tick posts or pages, choose what to change, and review the list before anything is written to your live site. The last 20 bulk changes can be undone. No emails are sent.</p>
      {err && <p className="error" role="alert">{err}</p>}
      {report && <div className="warnbox" role="status"><span><b>Done.</b> {report.changed.length} changed{report.unchanged ? `, ${report.unchanged} already right` : ""}{report.missing.length ? `, ${report.missing.length} no longer exist` : ""}{report.failed.length ? `, ${report.failed.length} failed` : ""}. <span className="muted small">({report.summary})</span>
        {report.failed.length > 0 && <details open><summary>Not changed</summary><ul>{report.failed.map((x) => <li key={x.id}>{x.title}: {x.error}</li>)}</ul></details>}</span>{report.batchId && <button disabled={busy} onClick={() => undo(report.batchId!)}>Undo this change</button>}</div>}
      {undone && <div className="warnbox" role="status"><span><b>Undone.</b> {undone.restored} restored.{undone.skipped.length > 0 && <details><summary>{undone.skipped.length} left as they are</summary><ul>{undone.skipped.map((x, i) => <li key={i}>{x.title}: {x.reason}</li>)}</ul></details>}{undone.failed.length > 0 && <ul>{undone.failed.map((x, i) => <li key={i} className="error">{x.title}: {x.error}</li>)}</ul>}</span></div>}

      {preview ? (
        <div className="ce-review"><h3>Review: {preview.summary}</h3>
          <p className="small"><b>{preview.willChange}</b> will change{preview.unchanged ? `, ${preview.unchanged} already match` : ""}{preview.missing ? `, ${preview.missing} no longer exist` : ""}.</p>
          <div className="ce-scroll"><table className="ce-table"><thead><tr><th>Title</th><th>Change</th></tr></thead><tbody>{preview.rows.map((r) => <tr key={r.id} className={r.changes.length ? "" : "ce-same"}><td>{r.title}</td><td>{r.missing ? "No longer exists" : r.changes.length ? r.changes.map((c) => <div key={c.field}><b>{c.field === "access" ? "Access" : c.field[0].toUpperCase() + c.field.slice(1)}:</b> {c.from} <span aria-hidden="true">→</span><span className="sr"> to </span> {c.to}</div>) : <span className="muted">Already like this</span>}</td></tr>)}</tbody></table></div>
          <div className="row"><button className="primary" disabled={busy || preview.willChange === 0} onClick={apply}>{busy ? "Applying…" : `Apply to ${preview.willChange} ${kind === "posts" ? "post" : "page"}${preview.willChange === 1 ? "" : "s"} on the live site`}</button><button disabled={busy} onClick={() => setPreview(null)}>Back</button></div>
        </div>
      ) : (<>
        <div className="ce-filters">
          <input type="search" aria-label="Search titles" placeholder="Search titles…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <select aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Any status</option><option value="published">Published</option><option value="draft">Draft</option><option value="scheduled">Scheduled</option></select>
          <select aria-label="Tag" value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })}><option value="">Any tag</option><option value="__none">No tags</option>{data?.tags.map((t) => <option key={t.slug} value={t.slug}>{t.name} ({t.count})</option>)}</select>
          <select aria-label="Access" value={f.access} onChange={(e) => setF({ ...f, access: e.target.value })}><option value="">Any access</option>{Object.entries(ACCESS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select aria-label="Featured" value={f.featured} onChange={(e) => setF({ ...f, featured: e.target.value })}><option value="">Featured or not</option><option value="yes">Featured</option><option value="no">Not featured</option></select>
          <span className="muted small">{loading ? "Loading…" : `${shown.length} of ${data?.items.length ?? 0}`}</span>
        </div>
        <div className="ce-scroll"><table className="ce-table"><thead><tr>
          <th><input type="checkbox" aria-label="Select all shown" checked={allShown} ref={(el) => { if (el) el.indeterminate = !allShown && someShown; }} onChange={() => { const n = new Set(sel); if (allShown) shown.forEach((i) => n.delete(i.id)); else shown.forEach((i) => n.add(i.id)); setSel(n); }} /></th><th>Title</th><th>Status</th><th>Access</th><th>Featured</th><th>Tags</th></tr></thead>
          <tbody>{shown.map((i) => <tr key={i.id} className={sel.has(i.id) ? "ce-on" : ""}><td><input type="checkbox" aria-label={`Select ${i.title}`} checked={sel.has(i.id)} onChange={() => {}} onClick={(e) => toggle(i.id, (e as unknown as MouseEvent).shiftKey)} /></td>
            <td>{i.title || <i>(untitled)</i>}</td><td><span className={`ce-badge ce-${i.status}`}>{i.status}</span></td><td>{accessText(i)}</td><td>{i.featured ? "★" : ""}</td><td>{i.tags.map((t) => t.name).join(", ")}</td></tr>)}
            {!loading && shown.length === 0 && <tr><td colSpan={6} className="muted">Nothing matches.</td></tr>}</tbody></table></div>
        <div className="ce-bar" role="group" aria-label="Changes to make">
          <b>{sel.size} selected</b>
          <fieldset><legend>Tags</legend><div className="row wrap"><select aria-label="Tag action" value={tagMode} onChange={(e) => setTagMode(e.target.value as TagMode)}><option value="add">Add</option><option value="remove">Remove</option><option value="set">Replace all with</option></select>
            <span className="ce-chips">{tagList.map((t) => <button key={t} className="chip" title="Remove" onClick={() => setTagList(tagList.filter((x) => x !== t))}>{t} ✕</button>)}<input list="ce-tags" aria-label="Tags" placeholder="Type a tag, Enter" value={tagText} onChange={(e) => setTagText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTags(tagText); } }} onBlur={() => addTags(tagText)} /></span>
            <datalist id="ce-tags">{data?.tags.map((t) => <option key={t.slug} value={t.name} />)}</datalist></div></fieldset>
          <fieldset><legend>Access</legend><select aria-label="Access" value={access} onChange={(e) => setAccess(e.target.value as any)}><option value="">No change</option>{Object.entries(ACCESS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            {access === "tiers" && <span className="ce-tiers">{data?.tiers.length ? data.tiers.map((t) => <label key={t.id} className="inline"><input type="checkbox" checked={tierIds.includes(t.id)} onChange={(e) => setTierIds(e.target.checked ? [...tierIds, t.id] : tierIds.filter((x) => x !== t.id))} /> {t.name}</label>) : <span className="muted small">No tiers found on this site</span>}</span>}</fieldset>
          <fieldset><legend>Status</legend><select aria-label="Status change" value={status} onChange={(e) => setStatus(e.target.value as any)}><option value="">No change</option><option value="published">Published</option><option value="draft">Draft</option></select></fieldset>
          <fieldset><legend>Featured</legend><select aria-label="Featured change" value={featured} onChange={(e) => setFeatured(e.target.value as any)}><option value="">No change</option><option value="yes">Featured</option><option value="no">Not featured</option></select></fieldset>
          <button className="primary" disabled={busy || sel.size === 0 || !hasChange} onClick={review}>{busy ? "Checking…" : "Review changes…"}</button>
        </div>
        {history.length > 0 && <details className="ce-hist"><summary>Recent bulk changes ({history.length})</summary><ul>{history.map((h) => <li key={h.id}><span>{new Date(h.created).toLocaleString()} · {h.count} {h.kind} · {h.summary} <span className="muted small">by {h.actor}</span></span> {h.undone ? <span className="muted small">undone</span> : <button disabled={busy} onClick={() => undo(h.id)}>Undo</button>}</li>)}</ul></details>}
      </>)}
    </div></div>
  );
}
