import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, useLayer, confirmDialog } from "./ui/index.ts";
import { api, type Site } from "./api.ts";

type Item = { id: string; title: string; slug: string; excerpt: string; metaTitle: string; metaDescription: string; ogImage: string; featureImage: string; imageAlt: string; seo: string[]; status: string; visibility: string; featured: boolean; tags: { name: string; slug: string }[]; tiers: string[]; updated_at: string | null; published_at?: string | null; url: string };
type Listing = { kind: "posts" | "pages"; items: Item[]; tags: { name: string; slug: string; count: number }[]; tiers: { id: string; name: string }[] };
type Row = { id: string; title: string; status?: string; missing?: boolean; changes: { field: string; from: string; to: string }[] };
type Preview = { summary: string; rows: Row[]; willChange: number; unchanged: number; missing: number };
type Report = { batchId: string | null; summary: string; changed: { id: string; title: string; fields: string[] }[]; unchanged: number; missing: string[]; failed: { id: string; title: string; error: string }[] };
type Batch = { id: string; kind: string; actor: string; created: number; summary: string; count: number; undone: boolean };
type SeoVals = { meta_title?: string; meta_description?: string; og_image?: string; image_alt?: string };
type SeoDraft = { id: string; title: string; seo?: SeoVals; problems?: string[]; notes?: string[]; skipped?: string; error?: string };
const SEO_FIELDS: { key: keyof SeoVals; label: string; max: number; rows: number }[] = [{ key: "meta_title", label: "Meta title", max: 300, rows: 1 }, { key: "meta_description", label: "Meta description", max: 500, rows: 3 }, { key: "og_image", label: "Sharing image address", max: 500, rows: 1 }, { key: "image_alt", label: "Featured image alt text", max: 125, rows: 1 }];
const SEO_WORDS: Record<string, string> = { title_long: "title over 60 characters", title_short: "title under 10 characters", description_missing: "no meta description", description_short: "meta description under 50 characters", description_long: "meta description over 160 characters", no_image: "no sharing image", alt_missing: "featured image has no alt text" };
type Draft = { id: string; title: string; current: string; draft?: string; skipped?: string; error?: string };
type Undone = { restored: number; skipped: { title: string; reason: string }[]; failed: { title: string; error: string }[] };
type TagMode = "add" | "remove" | "set"; type ExcerptMode = "" | "missing" | "all" | "clear";
const EXCERPT_MAX = 300;
const ACCESS = { public: "Public", members: "Members only", paid: "Paid members only", tiers: "Specific tiers" } as const;

/** A bulk editor for the live site's posts and pages: tags, access, published status and featured. Review first, apply, then undo if needed. */
export function ContentEditor({ site, onClose }: { site: Site; onClose: () => void }) {
  const [kind, setKind] = useState<"posts" | "pages">("posts"); const [data, setData] = useState<Listing | null>(null); const [err, setErr] = useState(""); const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<Set<string>>(new Set()); const last = useRef<string | null>(null);
  const [sort, setSort] = useState<{ key: "updated" | "published" | "title"; dir: "asc" | "desc" }>({ key: "updated", dir: "desc" });
  const [f, setF] = useState({ q: "", status: "", tag: "", access: "", featured: "", excerpt: "", seo: "" });
  const [seoFix, setSeoFix] = useState(false); const [seoMap, setSeoMap] = useState<Record<string, SeoVals>>({});
  const [tagMode, setTagMode] = useState<TagMode>("add"); const [tagList, setTagList] = useState<string[]>([]); const [tagText, setTagText] = useState("");
  const [access, setAccess] = useState<"" | keyof typeof ACCESS>(""); const [tierIds, setTierIds] = useState<string[]>([]); const [status, setStatus] = useState<"" | "published" | "draft">(""); const [featured, setFeatured] = useState<"" | "yes" | "no">("");
  const [exMode, setExMode] = useState<ExcerptMode>(""); const [excerpts, setExcerpts] = useState<Record<string, string>>({}); const [draftNote, setDraftNote] = useState<string[]>([]); const [progress, setProgress] = useState(""); const [editing, setEditing] = useState<Item | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null); const [report, setReport] = useState<Report | null>(null); const [undone, setUndone] = useState<Undone | null>(null); const [busy, setBusy] = useState(false); const [history, setHistory] = useState<Batch[]>([]);

  const load = async (k = kind) => { setLoading(true); setErr(""); try { setData(await api.get<Listing>(`/api/sites/${site.id}/content?kind=${k}`)); } catch (e) { setErr((e as Error).message); } setLoading(false); };
  const loadHistory = () => api.get<Batch[]>(`/api/sites/${site.id}/content-bulk`).then(setHistory).catch(() => setHistory([]));
  useEffect(() => { setSel(new Set()); setPreview(null); void load(kind); void loadHistory(); }, [kind, site.id]);

  const shown = useMemo(() => [...(data?.items ?? [])].filter((i) => {
    const q = f.q.trim().toLowerCase(); if (q && !`${i.title} ${i.slug}`.toLowerCase().includes(q)) return false;
    if (f.status && i.status !== f.status) return false; if (f.access && i.visibility !== f.access) return false;
    if (f.tag === "__none") { if (i.tags.length) return false; } else if (f.tag && !i.tags.some((t) => t.slug === f.tag)) return false;
    if (f.featured === "yes" && !i.featured) return false; if (f.featured === "no" && i.featured) return false; if (f.seo === "problems" && !i.seo.length) return false; if (f.seo === "ok" && i.seo.length) return false; if (f.excerpt === "none" && i.excerpt) return false; if (f.excerpt === "has" && !i.excerpt) return false; return true;
  }).sort((a, b) => {
    const m = sort.dir === "asc" ? 1 : -1;
    if (sort.key === "title") return m * a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
    const x = (sort.key === "published" ? a.published_at : a.updated_at) ?? "", y = (sort.key === "published" ? b.published_at : b.updated_at) ?? "";
    if (!x || !y) return x === y ? 0 : x ? -1 : 1; // no date (drafts) always last
    return m * (x < y ? -1 : x > y ? 1 : 0);
  }), [data, f, sort]);
  const sortBy = (key: "updated" | "published" | "title") => setSort((s) => s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "title" ? "asc" : "desc" });
  const sortTh = (key: "updated" | "published" | "title", label: string) => <th aria-sort={sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}><button className="ce-sort" onClick={() => sortBy(key)} title={`Sort by ${label.toLowerCase()}`}>{label}{sort.key === key ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</button></th>;
  const day = (d?: string | null) => d ? new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
  const allShown = shown.length > 0 && shown.every((i) => sel.has(i.id)); const someShown = shown.some((i) => sel.has(i.id));
  const toggle = (id: string, shift: boolean) => { const n = new Set(sel); if (shift && last.current) { const a = shown.findIndex((i) => i.id === last.current), b = shown.findIndex((i) => i.id === id); if (a >= 0 && b >= 0) { const on = !sel.has(id); for (const i of shown.slice(Math.min(a, b), Math.max(a, b) + 1)) on ? n.add(i.id) : n.delete(i.id); setSel(n); last.current = id; return; } } n.has(id) ? n.delete(id) : n.add(id); last.current = id; setSel(n); };
  const addTags = (raw: string) => { const names = raw.split(",").map((x) => x.trim()).filter(Boolean); if (names.length) setTagList((l) => [...l, ...names.filter((n) => !l.some((x) => x.toLowerCase() === n.toLowerCase()))]); setTagText(""); };

  const changes = () => {
    const c: Record<string, unknown> = {}; const tl = tagText.trim() ? [...tagList, ...tagText.split(",").map((x) => x.trim()).filter(Boolean)] : tagList;
    if (tl.length) c.tags = { [tagMode]: tl };
    if (access) c.visibility = { value: access, ...(access === "tiers" ? { tierIds } : {}) }; if (status) c.status = status; if (featured) c.featured = featured === "yes"; if (Object.keys(excerpts).length) c.excerpts = excerpts; if (Object.keys(seoMap).length) c.seo = seoMap; return c;
  };
  const hasChange = (Object.keys(changes()).length > 0 || exMode !== "" || seoFix) && !(access === "tiers" && tierIds.length === 0);
  /** Draft excerpts with the model in small batches, so a long list shows progress and one failure doesn't lose the rest. */
  const draftAll = async (ids: string[], overwrite: boolean): Promise<{ map: Record<string, string>; notes: string[] }> => {
    const map: Record<string, string> = {}; const notes: string[] = []; let done = 0;
    for (let i = 0; i < ids.length; i += 5) {
      setProgress(`Drafting excerpts… ${Math.min(i, ids.length)} of ${ids.length}`);
      const r = await api.post<{ drafts: Draft[] }>(`/api/sites/${site.id}/content-excerpt/drafts`, { kind, ids: ids.slice(i, i + 5), overwrite });
      for (const d of r.drafts) { done++; if (d.draft) map[d.id] = d.draft; else if (d.error) notes.push(`${d.title}: ${d.error}`); }
    }
    setProgress(""); return { map, notes };
  };
  /** Draft SEO fixes for the selected items that have problems, in small batches. */
  const draftSeo = async (ids: string[]): Promise<{ map: Record<string, SeoVals>; notes: string[] }> => {
    const map: Record<string, SeoVals> = {}; const notes: string[] = [];
    for (let i = 0; i < ids.length; i += 5) {
      setProgress(`Drafting SEO fixes… ${Math.min(i, ids.length)} of ${ids.length}`);
      const r = await api.post<{ drafts: SeoDraft[] }>(`/api/sites/${site.id}/content-seo/drafts`, { kind, ids: ids.slice(i, i + 5) });
      for (const d of r.drafts) { if (d.seo && Object.keys(d.seo).length) map[d.id] = d.seo; if (d.error) notes.push(`${d.title}: ${d.error}`); for (const n of d.notes ?? []) notes.push(`${d.title}: ${n}`); }
    }
    setProgress(""); return { map, notes };
  };
  const review = async () => {
    setBusy(true); setErr(""); setReport(null); setUndone(null); setDraftNote([]);
    try {
      let ex: Record<string, string> = {}; let notes: string[] = [];
      if (exMode === "clear") { for (const i of data!.items) if (sel.has(i.id) && i.excerpt) ex[i.id] = ""; }
      else if (exMode === "missing" || exMode === "all") { const r = await draftAll([...sel], exMode === "all"); ex = r.map; notes = r.notes; }
      let sm: Record<string, SeoVals> = {}; if (seoFix) { const r = await draftSeo([...sel]); sm = r.map; notes = [...notes, ...r.notes]; }
      setExcerpts(ex); setSeoMap(sm); setDraftNote(notes);
      const c = { ...changes(), ...(Object.keys(ex).length ? { excerpts: ex } : {}), ...(Object.keys(sm).length ? { seo: sm } : {}) }; if (!Object.keys(c).length) { setErr(notes.length ? `No excerpts could be drafted: ${notes.join("; ")}` : "Nothing to change for the chosen posts."); setBusy(false); return; }
      setPreview(await api.post<Preview>(`/api/sites/${site.id}/content-bulk/preview`, { kind, ids: [...sel], changes: c }));
    } catch (e) { setErr((e as Error).message); }
    setProgress(""); setBusy(false);
  };
  const resetForm = () => { setTagList([]); setTagText(""); setAccess(""); setTierIds([]); setStatus(""); setFeatured(""); setExMode(""); setExcerpts({}); setSeoFix(false); setSeoMap({}); setDraftNote([]); };
  const apply = async () => { setBusy(true); setErr(""); try { const r = await api.post<Report>(`/api/sites/${site.id}/content-bulk`, { kind, ids: [...sel], changes: changes() }); setReport(r); setPreview(null); setSel(new Set()); resetForm(); await load(); await loadHistory(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const undo = async (id: string) => { if (!(await confirmDialog({ message: "Put back the tags, access, status, featured setting, excerpt and SEO fields these posts had before that change? Anything edited since is left alone.", confirmLabel: "Undo change" }))) return; setBusy(true); setErr(""); try { setUndone(await api.post<Undone>(`/api/sites/${site.id}/content-bulk/${id}/undo`)); setReport(null); await load(); await loadHistory(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const tierName = (id: string) => data?.tiers.find((t) => t.id === id)?.name ?? id;
  const accessText = (i: Item) => i.visibility === "tiers" ? `Tiers: ${i.tiers.map(tierName).join(", ") || "none"}` : ACCESS[i.visibility as keyof typeof ACCESS] ?? i.visibility;

  const exCount = (id: string) => (excerpts[id] ?? "").length;
  const editedRows = preview?.rows.filter((r) => r.changes.some((c) => c.field === "excerpt")) ?? [];
  return (
    <Modal label={`Bulk edit content on ${site.name}`} onClose={onClose} size="auto" className="ce">
      <div className="ce-head"><h2>Content on {site.name}</h2>
        <div className="seg" role="tablist" aria-label="Kind">{(["posts", "pages"] as const).map((k) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}><span className="seg-t">{k === "posts" ? "Posts" : "Pages"}</span></button>)}</div>
        <button onClick={onClose}>Close</button></div>
      <p className="muted small">Click a title to edit one {kind === "posts" ? "post" : "page"}, or tick several and change them together. You review the list before anything is written to your live site, and the last 20 changes can be undone. No emails are sent.</p>
      {err && <p className="error" role="alert">{err}</p>}
      {report && <div className="warnbox" role="status"><span><b>Done.</b> {report.changed.length} changed{report.unchanged ? `, ${report.unchanged} already right` : ""}{report.missing.length ? `, ${report.missing.length} no longer exist` : ""}{report.failed.length ? `, ${report.failed.length} failed` : ""}. <span className="muted small">({report.summary})</span>
        {report.failed.length > 0 && <details open><summary>Not changed</summary><ul>{report.failed.map((x) => <li key={x.id}>{x.title}: {x.error}</li>)}</ul></details>}</span>{report.batchId && <button disabled={busy} onClick={() => undo(report.batchId!)}>Undo this change</button>}</div>}
      {undone && <div className="warnbox" role="status"><span><b>Undone.</b> {undone.restored} restored.{undone.skipped.length > 0 && <details><summary>{undone.skipped.length} left as they are</summary><ul>{undone.skipped.map((x, i) => <li key={i}>{x.title}: {x.reason}</li>)}</ul></details>}{undone.failed.length > 0 && <ul>{undone.failed.map((x, i) => <li key={i} className="error">{x.title}: {x.error}</li>)}</ul>}</span></div>}

      {preview ? (
        <div className="ce-review"><h3>Review: {preview.summary}</h3>
          <p className="small"><b>{preview.willChange}</b> will change{preview.unchanged ? `, ${preview.unchanged} already match` : ""}{preview.missing ? `, ${preview.missing} no longer exist` : ""}.{editedRows.length > 0 && <> Drafted excerpts and SEO text are editable here before you apply.</>}</p>
          {draftNote.length > 0 && <details className="small"><summary>{draftNote.length} could not be drafted</summary><ul>{draftNote.map((n, i) => <li key={i}>{n}</li>)}</ul></details>}
          <div className="ce-scroll"><table className="ce-table"><thead><tr><th>Title</th><th>Change</th></tr></thead><tbody>{preview.rows.map((r) => { const hasEx = r.changes.some((c) => c.field === "excerpt"); const seoCh = r.changes.filter((c) => SEO_FIELDS.some((x) => x.key === c.field)); const others = r.changes.filter((c) => c.field !== "excerpt" && !seoCh.includes(c)); const exFrom = r.changes.find((c) => c.field === "excerpt")?.from;
            return <tr key={r.id} className={r.changes.length ? "" : "ce-same"}><td>{r.title}</td><td>{r.missing ? "No longer exists" : r.changes.length ? <>{others.map((c) => <div key={c.field}><b>{c.field === "access" ? "Access" : c.field[0].toUpperCase() + c.field.slice(1)}:</b> {c.from} <span aria-hidden="true">→</span><span className="sr"> to </span> {c.to}</div>)}
              {seoCh.map((c) => { const fd = SEO_FIELDS.find((x) => x.key === c.field)!; const v = seoMap[r.id]?.[fd.key] ?? ""; return <label key={fd.key} className="ce-ex"><span><b>{fd.label}</b> <span className="muted small">was: {c.from}</span></span>{fd.rows > 1 ? <textarea rows={fd.rows} maxLength={fd.max} aria-label={`${fd.label} for ${r.title}`} value={v} onChange={(e) => setSeoMap({ ...seoMap, [r.id]: { ...seoMap[r.id], [fd.key]: e.target.value } })} /> : <input type="text" maxLength={fd.max} aria-label={`${fd.label} for ${r.title}`} value={v} onChange={(e) => setSeoMap({ ...seoMap, [r.id]: { ...seoMap[r.id], [fd.key]: e.target.value } })} />}{fd.key === "meta_title" && <span className={`small ${v.length > 60 ? "error" : "muted"}`}>{v.length} characters (search shows about 60)</span>}{fd.key === "meta_description" && <span className={`small ${v.length > 160 || (v.length > 0 && v.length < 50) ? "error" : "muted"}`}>{v.length} characters (aim for 50–160)</span>}</label>; })}
              {hasEx && <label className="ce-ex"><span><b>Excerpt</b> <span className="muted small">was: {exFrom}</span></span><textarea rows={3} maxLength={EXCERPT_MAX} aria-label={`Excerpt for ${r.title}`} value={excerpts[r.id] ?? ""} onChange={(e) => setExcerpts({ ...excerpts, [r.id]: e.target.value })} /><span className={`small ${exCount(r.id) > 280 ? "error" : "muted"}`}>{exCount(r.id)}/{EXCERPT_MAX}</span></label>}</> : <span className="muted">Already like this</span>}</td></tr>; })}</tbody></table></div>
          <div className="row"><button className="primary" disabled={busy || preview.willChange === 0} onClick={apply}>{busy ? "Applying…" : `Apply to ${preview.willChange} ${kind === "posts" ? "post" : "page"}${preview.willChange === 1 ? "" : "s"} on the live site`}</button><button disabled={busy} onClick={() => setPreview(null)}>Back</button></div>
        </div>
      ) : (<>
        <div className="ce-filters">
          <input type="search" aria-label="Search titles" placeholder="Search titles…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <select aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Any status</option><option value="published">Published</option><option value="draft">Draft</option><option value="scheduled">Scheduled</option></select>
          <select aria-label="Tag" value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })}><option value="">Any tag</option><option value="__none">No tags</option>{data?.tags.map((t) => <option key={t.slug} value={t.slug}>{t.name} ({t.count})</option>)}</select>
          <select aria-label="Access" value={f.access} onChange={(e) => setF({ ...f, access: e.target.value })}><option value="">Any access</option>{Object.entries(ACCESS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select aria-label="Featured" value={f.featured} onChange={(e) => setF({ ...f, featured: e.target.value })}><option value="">Featured or not</option><option value="yes">Featured</option><option value="no">Not featured</option></select>
          <select aria-label="SEO" value={f.seo} onChange={(e) => setF({ ...f, seo: e.target.value })}><option value="">Any SEO</option><option value="problems">Has SEO problems</option><option value="ok">No SEO problems</option></select>
          <select aria-label="Excerpt" value={f.excerpt} onChange={(e) => setF({ ...f, excerpt: e.target.value })}><option value="">Any excerpt</option><option value="none">No excerpt</option><option value="has">Has an excerpt</option></select>
          <span className="muted small">{loading ? "Loading…" : `${shown.length} of ${data?.items.length ?? 0}`}</span>
        </div>
        <div className="ce-scroll"><table className="ce-table"><thead><tr>
          <th><input type="checkbox" aria-label="Select all shown" checked={allShown} ref={(el) => { if (el) el.indeterminate = !allShown && someShown; }} onChange={() => { const n = new Set(sel); if (allShown) shown.forEach((i) => n.delete(i.id)); else shown.forEach((i) => n.add(i.id)); setSel(n); }} /></th>{sortTh("title", "Title")}<th>Status</th>{sortTh("published", "Published")}{sortTh("updated", "Updated")}<th>SEO</th><th>Access</th><th>Featured</th><th>Tags</th></tr></thead>
          <tbody>{shown.map((i) => <tr key={i.id} className={sel.has(i.id) ? "ce-on" : ""}><td><input type="checkbox" aria-label={`Select ${i.title}`} checked={sel.has(i.id)} onChange={() => {}} onClick={(e) => toggle(i.id, (e as unknown as MouseEvent).shiftKey)} /></td>
            <td><button className="ce-title" title="Edit this one" onClick={() => setEditing(i)}>{i.title || <i>(untitled)</i>}</button>{i.excerpt ? <div className="ce-excerpt">{i.excerpt}</div> : <div className="ce-excerpt ce-none">No excerpt</div>}</td><td><span className={`ce-badge ce-${i.status}`}>{i.status}</span></td><td className="ce-date">{day(i.published_at) || <span className="muted">—</span>}</td><td className="ce-date">{day(i.updated_at)}</td><td>{i.seo.length ? <span className="ce-badge ce-scheduled" title={i.seo.map((c) => SEO_WORDS[c] ?? c).join("; ")}>{i.seo.length} to fix</span> : <span className="ce-badge ce-published">OK</span>}</td><td>{accessText(i)}</td><td>{i.featured ? "★" : ""}</td><td>{i.tags.map((t) => t.name).join(", ")}</td></tr>)}
            {!loading && shown.length === 0 && <tr><td colSpan={9} className="muted">Nothing matches.</td></tr>}</tbody></table></div>
        <div className="ce-bar" role="group" aria-label="Changes to make to the selected items">
          <div className="ce-barhead"><b>{sel.size} selected</b>{sel.size > 0 && <button className="link" onClick={() => setSel(new Set())}>Clear selection</button>}<span className="ce-spacer" />{progress && <span className="muted small" role="status">{progress}</span>}
            <button className="primary" disabled={busy || sel.size === 0 || !hasChange} onClick={review}>{busy ? "Working…" : "Review changes…"}</button></div>
          <div className="ce-grid">
            <fieldset className="ce-card"><legend>Tags</legend><div className="row"><select aria-label="Tag action" value={tagMode} onChange={(e) => setTagMode(e.target.value as TagMode)}><option value="add">Add</option><option value="remove">Remove</option><option value="set">Replace all with</option></select>
              <input list="ce-tags" aria-label="Tags" placeholder="Type a tag, Enter" value={tagText} onChange={(e) => setTagText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTags(tagText); } }} onBlur={() => addTags(tagText)} /></div>
              {tagList.length > 0 && <span className="ce-chips">{tagList.map((t) => <button key={t} className="chip" title={`Remove ${t}`} onClick={() => setTagList(tagList.filter((x) => x !== t))}>{t} ✕</button>)}</span>}
              <datalist id="ce-tags">{data?.tags.map((t) => <option key={t.slug} value={t.name} />)}</datalist></fieldset>
            <fieldset className="ce-card"><legend>Access</legend><select aria-label="Access" value={access} onChange={(e) => setAccess(e.target.value as any)}><option value="">No change</option>{Object.entries(ACCESS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              {access === "tiers" && <span className="ce-tiers">{data?.tiers.length ? data.tiers.map((t) => <label key={t.id} className="inline"><input type="checkbox" checked={tierIds.includes(t.id)} onChange={(e) => setTierIds(e.target.checked ? [...tierIds, t.id] : tierIds.filter((x) => x !== t.id))} /> {t.name}</label>) : <span className="muted small">No tiers found on this site</span>}</span>}</fieldset>
            <fieldset className="ce-card"><legend>Status</legend><select aria-label="Status change" value={status} onChange={(e) => setStatus(e.target.value as any)}><option value="">No change</option><option value="published">Published</option><option value="draft">Draft</option></select></fieldset>
            <fieldset className="ce-card"><legend>Featured</legend><select aria-label="Featured change" value={featured} onChange={(e) => setFeatured(e.target.value as any)}><option value="">No change</option><option value="yes">Featured</option><option value="no">Not featured</option></select></fieldset>
            <fieldset className="ce-card"><legend>SEO</legend><select aria-label="SEO action" value={seoFix ? "fix" : ""} onChange={(e) => setSeoFix(e.target.value === "fix")}><option value="">No change</option><option value="fix">Fix problems with AI</option></select>
              {seoFix && <span className="muted small">Drafts a meta title and description where they are missing or the wrong length, a sharing image from your site’s cover, logo or icon, and alt text for featured images. The text of each item, and its featured picture if the model can see pictures, goes to your AI model. Items without problems are left alone, and you can edit every draft before applying.</span>}</fieldset>
            <fieldset className="ce-card"><legend>Excerpt</legend><select aria-label="Excerpt action" value={exMode} onChange={(e) => setExMode(e.target.value as ExcerptMode)}><option value="">No change</option><option value="missing">Draft with AI where missing</option><option value="all">Draft with AI for all selected</option><option value="clear">Clear excerpts</option></select>
              {(exMode === "missing" || exMode === "all") && <span className="muted small">Each item’s text, and its featured picture if the model can see pictures, goes to your AI model. You can edit every draft before applying.</span>}</fieldset>
          </div>
        </div>
        {history.length > 0 && <details className="ce-hist"><summary>Recent bulk changes ({history.length})</summary><ul>{history.map((h) => <li key={h.id}><span>{new Date(h.created).toLocaleString()} · {h.count} {h.kind} · {h.summary} <span className="muted small">by {h.actor}</span></span> {h.undone ? <span className="muted small">undone</span> : <button disabled={busy} onClick={() => undo(h.id)}>Undo</button>}</li>)}</ul></details>}
      </>)}
      {editing && data && <ItemEditor site={site} kind={kind} item={editing} data={data} onClose={() => setEditing(null)} onSaved={async (r) => { setEditing(null); setReport(r); setUndone(null); await load(); await loadHistory(); }} />}
    </Modal>
  );
}

/** Edit one post or page on its own: excerpt (typed or drafted by the AI), tags, access, status and featured. It saves through the same path as a bulk change, so it is logged and can be undone. */
function ItemEditor({ site, kind, item, data, onClose, onSaved }: { site: Site; kind: "posts" | "pages"; item: Item; data: Listing; onClose: () => void; onSaved: (r: Report) => void }) {
  const [excerpt, setExcerpt] = useState(item.excerpt); const [tags, setTags] = useState(item.tags.map((t) => t.name)); const [tagText, setTagText] = useState("");
  const [access, setAccess] = useState(item.visibility); const [tierIds, setTierIds] = useState(item.tiers); const [status, setStatus] = useState(item.status); const [featured, setFeatured] = useState(item.featured);
  const [seo, setSeo] = useState<Required<SeoVals>>({ meta_title: item.metaTitle, meta_description: item.metaDescription, og_image: item.ogImage, image_alt: item.imageAlt }); const [seoBusy, setSeoBusy] = useState(false);
  const [busy, setBusy] = useState(false); const [drafting, setDrafting] = useState(false); const [err, setErr] = useState(""); const [note, setNote] = useState("");
  const orig: Required<SeoVals> = { meta_title: item.metaTitle, meta_description: item.metaDescription, og_image: item.ogImage, image_alt: item.imageAlt };
  const seoChanged = Object.fromEntries((Object.keys(orig) as (keyof SeoVals)[]).filter((k) => seo[k].trim() !== orig[k].trim()).map((k) => [k, seo[k]])) as SeoVals;
  const suggestSeo = async () => { setSeoBusy(true); setErr(""); setNote(""); try { const r = await api.post<{ drafts: SeoDraft[] }>(`/api/sites/${site.id}/content-seo/drafts`, { kind, ids: [item.id] }); const d = r.drafts[0]; if (d?.skipped) setNote("No SEO problems found here."); else if (d?.error) setErr(d.error); else { setSeo({ ...seo, ...d.seo }); setNote(`Drafted${d?.notes?.length ? `. ${d.notes.join(". ")}` : ""}. Edit it, then save.`); } } catch (e) { setErr((e as Error).message); } setSeoBusy(false); };
  const addTag = (raw: string) => { const names = raw.split(",").map((x) => x.trim()).filter(Boolean); if (names.length) setTags((l) => [...l, ...names.filter((n) => !l.some((x) => x.toLowerCase() === n.toLowerCase()))]); setTagText(""); };
  const allTags = tagText.trim() ? [...tags, ...tagText.split(",").map((x) => x.trim()).filter(Boolean)] : tags;
  const sameTags = allTags.map((t) => t.toLowerCase()).join("|") === item.tags.map((t) => t.name.toLowerCase()).join("|");
  const sameTiers = [...tierIds].sort().join() === [...item.tiers].sort().join();
  const changes: Record<string, unknown> = {};
  if (excerpt.trim() !== item.excerpt.trim()) changes.excerpts = { [item.id]: excerpt.trim() };
  if (Object.keys(seoChanged).length) changes.seo = { [item.id]: seoChanged };
  if (!sameTags) changes.tags = { set: allTags };
  if (access !== item.visibility || (access === "tiers" && !sameTiers)) changes.visibility = { value: access, ...(access === "tiers" ? { tierIds } : {}) };
  if (status !== item.status && (status === "published" || status === "draft")) changes.status = status;
  if (featured !== item.featured) changes.featured = featured;
  const dirty = Object.keys(changes).length > 0 && !(access === "tiers" && tierIds.length === 0);
  const drawer = useRef<HTMLDivElement>(null); useLayer(() => drawer.current, busy ? undefined : onClose);
  const draft = async () => { setDrafting(true); setErr(""); setNote(""); try { const r = await api.post<{ draft: string }>(`/api/sites/${site.id}/content-excerpt/draft`, { kind, id: item.id }); setExcerpt(r.draft); setNote("Drafted from the text and featured picture. Edit it, then save."); } catch (e) { setErr((e as Error).message); } setDrafting(false); };
  const save = async () => { setBusy(true); setErr(""); try { const r = await api.post<Report>(`/api/sites/${site.id}/content-bulk`, { kind, ids: [item.id], changes }); if (r.failed.length) setErr(r.failed[0].error); else onSaved(r); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  return (
    <div className="ce-drawer" ref={drawer} role="dialog" aria-modal="true" tabIndex={-1} aria-label={`Edit ${item.title}`} onClick={(e) => e.stopPropagation()}>
      <div className="ce-drhead"><div><h3>{item.title || "(untitled)"}</h3><span className={`ce-badge ce-${item.status}`}>{item.status}</span> {item.url && <a className="small" href={item.url} target="_blank" rel="noreferrer">View on the site ↗</a>}</div><button onClick={onClose} aria-label="Close editor">✕</button></div>
      <div className="ce-drbody">
        <label className="ce-field"><span>Excerpt <span className="muted small">(shown under the title and in search and social previews)</span></span>
          <textarea rows={5} maxLength={EXCERPT_MAX} value={excerpt} onChange={(e) => setExcerpt(e.target.value)} placeholder="One or two sentences that make someone want to read it" />
          <span className="row"><button type="button" disabled={drafting || busy} onClick={draft}>{drafting ? "Drafting…" : excerpt.trim() ? "Redraft with AI" : "Draft with AI"}</button>{excerpt !== item.excerpt && <button type="button" className="link" onClick={() => setExcerpt(item.excerpt)}>Revert</button>}<span className="ce-spacer" /><span className={`small ${excerpt.length > 280 ? "error" : "muted"}`}>{excerpt.length}/{EXCERPT_MAX}</span></span></label>
        {note && <p className="okmsg small" role="status">{note}</p>}
        <fieldset className="ce-field ce-seo"><legend>Search and sharing {item.seo.length > 0 && <span className="ce-badge ce-scheduled" title={item.seo.map((c) => SEO_WORDS[c] ?? c).join("; ")}>{item.seo.length} to fix</span>}</legend>
          {item.seo.length > 0 && <ul className="small muted">{item.seo.map((c) => <li key={c}>{SEO_WORDS[c] ?? c}</li>)}</ul>}
          {SEO_FIELDS.map((fd) => <label key={fd.key} className="ce-field"><span>{fd.label}</span>{fd.rows > 1 ? <textarea rows={fd.rows} maxLength={fd.max} value={seo[fd.key]} onChange={(e) => setSeo({ ...seo, [fd.key]: e.target.value })} /> : <input type="text" maxLength={fd.max} value={seo[fd.key]} disabled={fd.key === "image_alt" && !item.featureImage} placeholder={fd.key === "image_alt" && !item.featureImage ? "No featured image" : ""} onChange={(e) => setSeo({ ...seo, [fd.key]: e.target.value })} />}
            {fd.key === "meta_title" && <span className={`small ${seo.meta_title.length > 60 ? "error" : "muted"}`}>{seo.meta_title.length} characters (search shows about 60; empty uses the title)</span>}
            {fd.key === "meta_description" && <span className={`small ${seo.meta_description.length > 160 || (seo.meta_description.length > 0 && seo.meta_description.length < 50) ? "error" : "muted"}`}>{seo.meta_description.length} characters (aim for 50–160)</span>}</label>)}
          <span className="row"><button type="button" disabled={seoBusy || busy} onClick={suggestSeo}>{seoBusy ? "Drafting…" : "Fix with AI"}</button>{Object.keys(seoChanged).length > 0 && <button type="button" className="link" onClick={() => setSeo(orig)}>Revert</button>}</span></fieldset>
        <div className="ce-field"><span>Tags</span><span className="ce-chips">{tags.map((t) => <button key={t} type="button" className="chip" title={`Remove ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>{t} ✕</button>)}
          <input list="ce-tags-one" aria-label="Add a tag" placeholder="Add a tag, Enter" value={tagText} onChange={(e) => setTagText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(tagText); } }} onBlur={() => addTag(tagText)} /></span>
          <datalist id="ce-tags-one">{data.tags.map((t) => <option key={t.slug} value={t.name} />)}</datalist></div>
        <div className="ce-two"><label className="ce-field"><span>Access</span><select value={access} onChange={(e) => setAccess(e.target.value)}>{Object.entries(ACCESS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="ce-field"><span>Status</span><select value={status} onChange={(e) => setStatus(e.target.value)}>{item.status === "scheduled" && <option value="scheduled">Scheduled (unchanged)</option>}<option value="published">Published</option><option value="draft">Draft</option></select></label></div>
        {access === "tiers" && <div className="ce-field"><span>Tiers</span><span className="ce-tiers">{data.tiers.length ? data.tiers.map((t) => <label key={t.id} className="inline"><input type="checkbox" checked={tierIds.includes(t.id)} onChange={(e) => setTierIds(e.target.checked ? [...tierIds, t.id] : tierIds.filter((x) => x !== t.id))} /> {t.name}</label>) : <span className="muted small">No tiers found on this site</span>}</span></div>}
        <label className="check"><input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} /> Featured</label>
        {err && <p className="error" role="alert">{err}</p>}
      </div>
      <div className="ce-drfoot"><button className="primary" disabled={busy || !dirty} onClick={save}>{busy ? "Saving…" : "Save to the live site"}</button><button onClick={onClose} disabled={busy}>Cancel</button><span className="muted small">Saved changes can be undone from Recent bulk changes.</span></div>
    </div>
  );
}
