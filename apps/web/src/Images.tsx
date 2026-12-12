import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, ToolPanel, confirmDialog, Tabs, EmptyState, Loading, Button } from "./ui/index.ts";
import { api, ApiError } from "./api.ts";

type Picked = { ref: string; alt: string };
type Usage = { themeId: string; themeName: string; page: string; sectionId: string; section: string };
type Asset = { file: string; ref: string; mime: string; size: number; width: number; height: number; alt: string; credit: string; source: string; created: number; usage: Usage[] };
type Photo = { id: string; provider: "unsplash" | "pexels"; thumb: string; full: string; width: number; height: number; alt: string; author: string; authorUrl: string; sourceUrl: string; color?: string; downloadLocation?: string };
type Msg = { provider: string; message: string };
type Tab = "mine" | "photos" | "logos" | "ghost";
const COLORS = ["black_and_white", "black", "white", "yellow", "orange", "red", "pink", "purple", "blue", "teal", "green", "brown", "gray"];
const prettyColor = (c: string) => c.replace(/_/g, " & ").replace(/^./, (x) => x.toUpperCase());
const assetFile = (ref: string) => (ref.startsWith("asset:") ? ref.slice(6) : "");
const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const imageSrc = (v: string) => (assetFile(v) ? `/api/assets/${assetFile(v)}` : /^https?:\/\//.test(v) ? v : "");

/** The Images browser: Your images / Photos / Logos / Ghost. `ImagesPanel` is the editor's full-height panel; `ImagesModal` is the chooser in `pick` mode ("Use" hands the image back). */
function ImagesBody({ siteId, pick, onPick, onClose, initialTab = "mine" }: { siteId: string | null; pick?: boolean; onPick?: (p: Picked) => void; onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const done = (img: { ref: string; alt: string }, saved: string) => { if (pick && onPick) { onPick({ ref: img.ref, alt: img.alt }); onClose(); } else setNote({ ok: true, text: saved }); };
  return (<>
      <Tabs className="row wrap" label="Image sources" value={tab} onChange={(t) => { setTab(t); setNote(null); }} items={([["mine", "Your images"], ["photos", "Photos"], ["logos", "Logos"], ["ghost", "Ghost"]] as [Tab, string][]).map(([id, label]) => ({ id, label }))} />
      {note && <p className={note.ok ? "okmsg" : "error"} role="status">{note.text}</p>}
      {tab === "mine" && <MyImages pick={!!pick} onUse={(a) => done(a, "")} setNote={setNote} />}
      {tab === "photos" && <Photos pick={!!pick} onDone={done} setNote={setNote} />}
      {tab === "logos" && <Logos pick={!!pick} onDone={done} setNote={setNote} />}
      {tab === "ghost" && <GhostImages siteId={siteId} pick={!!pick} onDone={done} setNote={setNote} />}
  </>);
}

export function ImagesPanel({ siteId, onClose }: { siteId: string | null; onClose: () => void }) {
  return <ToolPanel label="Images" className="imgs" onClose={onClose}><ImagesBody siteId={siteId} onClose={onClose} /></ToolPanel>;
}

export function ImagesModal(props: { siteId: string | null; pick?: boolean; onPick?: (p: Picked) => void; onClose: () => void; initialTab?: Tab }) {
  return (
    <Modal label="Images" onClose={props.onClose} size="lg" className="imgs">
      <div className="row between"><h2>{props.pick ? "Choose an image" : "Images"}</h2><Button onClick={props.onClose} aria-label="Close">✕</Button></div>
      <ImagesBody {...props} />
    </Modal>
  );
}

type SetNote = (n: { ok: boolean; text: string } | null) => void;

function MyImages({ pick, onUse, setNote }: { pick: boolean; onUse: (a: Asset) => void; setNote: SetNote }) {
  const [items, setItems] = useState<Asset[] | null>(null); const [q, setQ] = useState(""); const [busy, setBusy] = useState(""); const [drag, setDrag] = useState(false);
  const [edit, setEdit] = useState<Record<string, string>>({}); const fileRef = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => { try { setItems(await api.get<Asset[]>(`/api/images?q=${encodeURIComponent(q)}`)); } catch (e) { setNote({ ok: false, text: (e as Error).message }); } }, [q]);
  useEffect(() => { const t = setTimeout(() => void load(), 200); return () => clearTimeout(t); }, [load]);
  const upload = async (files: FileList | File[]) => {
    setBusy("upload"); setNote(null);
    for (const f of Array.from(files)) { try { const r = await api.postFile<{ optimized?: { before: number; after: number; resized: boolean } }>(`/api/assets?alt=${encodeURIComponent(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 100))}`, f); if (r.optimized) setNote({ ok: true, text: `${f.name}: optimized for the web, ${fmtSize(r.optimized.before)} → ${fmtSize(r.optimized.after)}${r.optimized.resized ? " (resized)" : ""}.` }); } catch (e) { setNote({ ok: false, text: `${f.name}: ${(e as Error).message}` }); } }
    setBusy(""); await load();
  };
  const del = async (a: Asset) => {
    if (!(await confirmDialog({ message: a.usage.length ? `This image is used in ${a.usage.length} place(s). Delete it anyway?\n${a.usage.slice(0, 6).map((u) => `• ${u.themeName} · ${u.page} · ${u.section}`).join("\n")}` : "Delete this image?", confirmLabel: "Delete", danger: true }))) return;
    try { await api.del(`/api/images/${a.file}${a.usage.length ? "?force=1" : ""}`); await load(); } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
  };
  const saveAlt = async (a: Asset) => { try { await api.patch(`/api/images/${a.file}`, { alt: edit[a.file] ?? a.alt }); setEdit((m) => { const n = { ...m }; delete n[a.file]; return n; }); await load(); } catch (e) { setNote({ ok: false, text: (e as Error).message }); } };
  const describe = async (a: Asset) => { setBusy(a.file); setNote(null); try { const r = await api.post<{ alt: string }>(`/api/images/${a.file}/describe`); setEdit((m) => ({ ...m, [a.file]: r.alt })); } catch (e) { setNote({ ok: false, text: (e as Error).message }); } setBusy(""); };
  const missing = (items ?? []).filter((a) => !a.alt.trim());
  const describeAll = async () => { setBusy("all"); setNote(null); let n = 0; for (const a of missing) { try { const r = await api.post<{ alt: string }>(`/api/images/${a.file}/describe`); await api.patch(`/api/images/${a.file}`, { alt: r.alt }); n++; } catch (e) { setNote({ ok: false, text: `Stopped after ${n}: ${(e as Error).message}` }); setBusy(""); await load(); return; } } setBusy(""); setNote({ ok: true, text: `Wrote alt text for ${n} image(s).` }); await load(); };
  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) void upload(e.dataTransfer.files); }} className={drag ? "dropzone on" : "dropzone"}>
      <div className="row wrap">
        <input className="grow" placeholder="Search your images" aria-label="Search your images" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button variant="primary" disabled={busy === "upload"} onClick={() => fileRef.current?.click()}>{busy === "upload" ? "Uploading…" : "Upload"}</Button>
        <input ref={fileRef} type="file" hidden multiple accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => { if (e.target.files) void upload(e.target.files); e.target.value = ""; }} />
        {missing.length > 0 && <Button disabled={!!busy} onClick={describeAll} title="Uses your AI model (it must be able to see images)">✨ Describe {missing.length} without alt text</Button>}
      </div>
      <p className="muted small">Drop pictures here to add them. Pictures are stored with your theme, so your site never depends on this editor to show them.</p>
      {items && !items.length && <EmptyState>{q ? "No images match." : "No images yet. Upload some, or find free photos and logos in the other tabs."}</EmptyState>}
      <ul className="igrid">{(items ?? []).map((a) => {
        const draft = edit[a.file]; const editing = draft !== undefined;
        return (
          <li key={a.file} className="itile">
            <button className="ithumb" onClick={() => pick && onUse(a)} disabled={!pick} aria-label={pick ? `Use ${a.alt || "this image"}` : a.alt || "Image"}><img src={`/api/assets/${a.file}`} alt={a.alt} loading="lazy" width={a.width || undefined} height={a.height || undefined} /></button>
            <div className="imeta small">
              <span className="muted">{a.width}×{a.height} · {(a.size / 1024).toFixed(0)} KB{a.usage.length ? ` · used ${a.usage.length}×` : ""}</span>
              {a.credit && <span className="muted">{a.credit}</span>}
              {a.usage.length > 0 && <span className="muted" title={a.usage.map((u) => `${u.themeName} · ${u.page} · ${u.section}`).join("\n")}>Used in: {[...new Set(a.usage.map((u) => u.themeName))].join(", ")}</span>}
              <label className="small">Alt text<input value={editing ? draft : a.alt} placeholder="Describe the picture" onChange={(e) => setEdit({ ...edit, [a.file]: e.target.value })} /></label>
              <div className="row wrap">
                {editing && <Button onClick={() => saveAlt(a)}>Save alt</Button>}
                <Button disabled={busy === a.file} onClick={() => describe(a)} title="Uses your AI model (it must be able to see images)">{busy === a.file ? "…" : "✨"}</Button>
                {pick && <Button variant="primary" onClick={() => onUse(a)}>Use</Button>}
                <Button variant="danger" onClick={() => del(a)} aria-label="Delete image">Delete</Button>
              </div>
            </div>
          </li>); })}</ul>
    </div>
  );
}

function Problems({ errors, notes }: { errors: Msg[]; notes?: string[] }) {
  return <>{errors.map((e, i) => <p key={i} className={e.provider === "setup" ? "warnbox" : "error small"} role="status">{e.message}</p>)}{(notes ?? []).map((n, i) => <p key={i} className="muted small">{n}</p>)}</>;
}

function Photos({ pick, onDone, setNote }: { pick: boolean; onDone: (a: { ref: string; alt: string }, saved: string) => void; setNote: SetNote }) {
  const [q, setQ] = useState(""); const [orientation, setOrientation] = useState(""); const [color, setColor] = useState(""); const [page, setPage] = useState(1);
  const [res, setRes] = useState<Photo[]>([]); const [errors, setErrors] = useState<Msg[]>([]); const [notes, setNotes] = useState<string[]>([]); const [busy, setBusy] = useState(false); const [searched, setSearched] = useState(false); const [sel, setSel] = useState<Photo | null>(null);
  const search = async (p: number) => {
    if (!q.trim()) return; setBusy(true); setNote(null);
    try {
      const r = await api.get<{ results: Photo[]; errors: Msg[]; notes: string[] }>(`/api/images/photos?q=${encodeURIComponent(q.trim())}&page=${p}${orientation ? `&orientation=${orientation}` : ""}${color ? `&color=${color}` : ""}`);
      setRes((cur) => (p === 1 ? r.results : [...cur, ...r.results])); setErrors(r.errors); setNotes(r.notes); setPage(p); setSearched(true);
    } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  const take = async (p: Photo, use: boolean) => {
    setBusy(true); setNote(null);
    try { const a = await api.post<{ ref: string; alt: string }>("/api/images/import", { provider: p.provider, url: p.full, alt: p.alt, author: p.author, sourceUrl: p.sourceUrl, ...(p.downloadLocation ? { downloadLocation: p.downloadLocation } : {}) }); if (use) onDone({ ref: a.ref, alt: a.alt || p.alt }, "Saved to Your images."); else setNote({ ok: true, text: "Saved to Your images." }); }
    catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  return (
    <div>
      <form className="row wrap" onSubmit={(e) => { e.preventDefault(); setSel(null); void search(1); }}>
        <input className="grow" placeholder="Search free photos (Unsplash and Pexels)" aria-label="Search photos" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Shape" value={orientation} onChange={(e) => setOrientation(e.target.value)}><option value="">Any shape</option><option value="landscape">Landscape</option><option value="portrait">Portrait</option><option value="square">Square</option></select>
        <select aria-label="Colour" value={color} onChange={(e) => setColor(e.target.value)}><option value="">Any colour</option>{COLORS.map((c) => <option key={c} value={c}>{prettyColor(c)}</option>)}</select>
        <Button variant="primary" type="submit" disabled={busy || !q.trim()}>{busy && page === 1 ? "Searching…" : "Search"}</Button>
      </form>
      <Problems errors={errors} notes={notes} />
      {sel && (
        <div className="pdetail"><img src={sel.full} alt={sel.alt || "Selected photo"} />
          <div className="small"><p>{sel.alt || "Photo"}</p><p className="muted">By <a href={sel.authorUrl || sel.sourceUrl} target="_blank" rel="noopener noreferrer">{sel.author || "unknown"}</a> on {sel.provider === "unsplash" ? "Unsplash" : "Pexels"} · {sel.width}×{sel.height}</p>
            <div className="row wrap">{pick && <Button variant="primary" disabled={busy} onClick={() => take(sel, true)}>Use this photo</Button>}<Button disabled={busy} onClick={() => take(sel, false)}>Save to Your images</Button><Button onClick={() => setSel(null)}>Back to results</Button></div></div></div>)}
      {!sel && <>
        {searched && !res.length && !errors.length && <p className="muted">No photos found. Try another search.</p>}
        <ul className="igrid photos">{res.map((p) => (
          <li key={`${p.provider}${p.id}`} className="itile"><button className="ithumb" aria-label={`Preview ${p.alt || "photo"} by ${p.author}`} onClick={() => setSel(p)}><img src={p.thumb} alt={p.alt} loading="lazy" style={p.color ? { background: p.color } : undefined} /></button>
            <div className="imeta small muted">{p.author} · {p.provider === "unsplash" ? "Unsplash" : "Pexels"}</div></li>))}</ul>
        {res.length > 0 && <Button disabled={busy} onClick={() => search(page + 1)}>{busy ? "Loading…" : "Load more"}</Button>}</>}
    </div>
  );
}

function Logos({ pick, onDone, setNote }: { pick: boolean; onDone: (a: { ref: string; alt: string }, saved: string) => void; setNote: SetNote }) {
  const [q, setQ] = useState(""); const [grey, setGrey] = useState(false); const [dark, setDark] = useState(false);
  const [res, setRes] = useState<{ name: string; domain: string }[]>([]); const [errors, setErrors] = useState<Msg[]>([]); const [busy, setBusy] = useState(false); const [searched, setSearched] = useState(false);
  const search = async () => { if (!q.trim()) return; setBusy(true); setNote(null); try { const r = await api.get<{ results: { name: string; domain: string }[]; errors: Msg[] }>(`/api/images/logos?q=${encodeURIComponent(q.trim())}`); setRes(r.results); setErrors(r.errors); setSearched(true); } catch (e) { setNote({ ok: false, text: (e as Error).message }); } setBusy(false); };
  const take = async (l: { name: string; domain: string }, use: boolean) => {
    setBusy(true); setNote(null);
    try { const a = await api.post<{ ref: string; alt: string }>("/api/images/import", { provider: "logodev", domain: l.domain, greyscale: grey, dark, alt: `${l.name} logo` }); if (use) onDone({ ref: a.ref, alt: a.alt || `${l.name} logo` }, "Saved."); else setNote({ ok: true, text: `${l.name} logo saved to Your images.` }); }
    catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  const qs = `${grey ? "&greyscale=1" : ""}${dark ? "&dark=1" : ""}`;
  return (
    <div>
      <form className="row wrap" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input className="grow" placeholder="Company name or website (stripe.com)" aria-label="Search logos" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={grey} onChange={(e) => setGrey(e.target.checked)} /> Greyscale</label>
        <label className="check"><input type="checkbox" checked={dark} onChange={(e) => setDark(e.target.checked)} /> For dark backgrounds</label>
        <Button variant="primary" type="submit" disabled={busy || !q.trim()}>Search</Button>
      </form>
      <Problems errors={errors} />
      {searched && !res.length && !errors.length && <p className="muted">No logos found.</p>}
      <ul className="igrid logos">{res.map((l) => (
        <li key={l.domain} className="itile"><span className="ithumb logo"><img src={`/api/images/logo/${l.domain}?size=200${qs}`} alt={`${l.name} logo`} loading="lazy" /></span>
          <div className="imeta small"><b>{l.name}</b><span className="muted">{l.domain}</span>
            <div className="row wrap">{pick && <Button variant="primary" disabled={busy} onClick={() => take(l, true)}>Use</Button>}<Button disabled={busy} onClick={() => take(l, false)}>Save</Button></div></div></li>))}</ul>
    </div>
  );
}

function GhostImages({ siteId, pick, onDone, setNote }: { siteId: string | null; pick: boolean; onDone: (a: { ref: string; alt: string }, saved: string) => void; setNote: SetNote }) {
  const [v, setV] = useState<Record<string, string> | null>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!siteId) return; api.get<Record<string, string>>(`/api/sites/${siteId}/ghost-settings`).then(setV).catch((e) => setErr(e.message)); }, [siteId]);
  const [lib, setLib] = useState<{ url: string; alt: string; where: string }[] | null>(null); const [lq, setLq] = useState(""); const [lerr, setLerr] = useState("");
  useEffect(() => { if (!siteId) return; const h = setTimeout(() => { api.get<{ url: string; alt: string; where: string }[]>(`/api/sites/${siteId}/ghost-library${lq.trim() ? `?q=${encodeURIComponent(lq.trim())}` : ""}`).then((r) => { setLib(r); setLerr(""); }).catch((e) => setLerr(e.message)); }, lq ? 300 : 0); return () => clearTimeout(h); }, [siteId, lq]);
  if (!siteId) return <p className="muted">Link this theme to a Ghost site (when you create it, or on the dashboard) to use that site's logo, icon and cover here.</p>;
  const rows: [string, string][] = [["logo", "Logo"], ["icon", "Icon"], ["cover_image", "Cover image"]];
  const take = async (key: string, label: string, use: boolean) => {
    setBusy(true); setNote(null);
    try { const a = await api.post<{ ref: string; alt: string }>("/api/images/import", { provider: "ghost", siteId, url: v![key], alt: `${label} of the site` }); if (use) onDone({ ref: a.ref, alt: a.alt || label }, "Saved."); else setNote({ ok: true, text: `${label} saved to Your images.` }); }
    catch (e) { setNote({ ok: false, text: e instanceof ApiError ? e.message : "Could not copy that image" }); }
    setBusy(false);
  };
  const takeUrl = async (i: { url: string; alt: string; where: string }, use: boolean) => {
    setBusy(true); setNote(null);
    try { const a = await api.post<{ ref: string; alt: string }>("/api/images/import", { provider: "ghost", siteId, url: i.url, alt: i.alt || "" }); if (use) onDone({ ref: a.ref, alt: a.alt || i.alt }, "Saved."); else setNote({ ok: true, text: "Saved to Your images, ready to reuse." }); }
    catch (e) { setNote({ ok: false, text: e instanceof ApiError ? e.message : "Could not copy that image" }); }
    setBusy(false);
  };
  return (
    <div>{err && <p className="error">{err}</p>}{!v && !err && <Loading>Loading from Ghost…</Loading>}
      <ul className="igrid logos">{v && rows.map(([k, label]) => (
        <li key={k} className="itile"><span className="ithumb logo">{v[k] ? <img src={v[k]} alt={label} /> : <span className="muted small">Not set in Ghost</span>}</span>
          <div className="imeta small"><b>{label}</b><div className="row wrap">{pick && <Button variant="primary" disabled={busy || !v[k]} onClick={() => take(k, label, true)}>Use</Button>}<Button disabled={busy || !v[k]} onClick={() => take(k, label, false)}>Save</Button></div></div></li>))}</ul>
      <p className="muted small">Change these under “Ghost settings → Images”.</p>
      <h3 className="small">Pictures on the site</h3>
      <input aria-label="Search the site's pictures" placeholder="Search by post, tag or alt text" value={lq} onChange={(e) => setLq(e.target.value)} />
      {lerr && <p className="error">{lerr}</p>}{!lib && !lerr && <Loading>Loading the site's pictures…</Loading>}
      {lib && !lib.length && <EmptyState small>{lq ? "No pictures match." : "No pictures found in the site's posts, pages, tags or authors yet."}</EmptyState>}
      <ul className="igrid">{lib?.map((i) => (
        <li key={i.url} className="itile"><span className="ithumb"><img src={i.url} alt={i.alt} loading="lazy" /></span>
          <div className="imeta small"><span title={i.where} className="clip">{i.where}</span><div className="row wrap">{pick && <Button variant="primary" disabled={busy} onClick={() => takeUrl(i, true)}>Use</Button>}<Button disabled={busy} onClick={() => takeUrl(i, false)}>Save</Button></div></div></li>))}</ul>
      <p className="muted small">Gathered from posts, pages, tags, authors and settings; Ghost has no list of every uploaded file. “Save” copies a picture into Your images so it can be used in any theme's image setting.</p>
    </div>
  );
}

/** A picture field: thumbnail, "Choose…" (opens the library), a URL box, and Remove. `onChange` also receives the image's alt text. */
export function ImageInput({ value, label, siteId, onChange }: { value: string; label: string; siteId: string | null; onChange: (v: string, alt?: string) => void }) {
  const [open, setOpen] = useState(false); const [draft, setDraft] = useState(value); const src = imageSrc(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className="imginput">
      <span className="small">{label}</span>
      <div className="row">
        <span className="iprev">{src ? <img src={src} alt="" /> : <span className="muted small">none</span>}</span>
        <div className="stack grow">
          <div className="row wrap"><Button type="button" onClick={() => setOpen(true)}>{value ? "Change…" : "Choose…"}</Button>{value && <Button variant="danger" type="button" onClick={() => onChange("")}>Remove</Button>}</div>
          <input value={assetFile(draft) ? "Library image" : draft} readOnly={!!assetFile(draft)} aria-label={`${label} URL`} placeholder="…or paste an image URL" onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (!assetFile(draft) && draft !== value) onChange(draft.trim()); }} />
        </div>
      </div>
      {open && <ImagesModal pick siteId={siteId} onClose={() => setOpen(false)} onPick={(p) => onChange(p.ref, p.alt)} />}
    </div>
  );
}
