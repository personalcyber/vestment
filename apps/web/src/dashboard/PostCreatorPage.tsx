import { type Site, api } from "../api.ts";
import { useEffect, useState } from "react";
import { Banner, Button, Field, Tabs } from "../ui/index.ts";

type Draft = { title: string; excerpt: string; html: string; placeholders: { kind: string; note: string }[] };
type Saved = { id: string; status: "draft"; title: string; editUrl: string; placeholders: number; removed?: string[] };
const EXCERPT_MAX = 300; const MAX_REFS = 5;
type RefItem = { id: string; title: string; status: string; url: string; updated: string };
type Ref = { kind: "posts" | "pages"; id: string; title: string };
const PH = /\[(IMAGE|GALLERY|VIDEO|AUDIO|EMBED|CALLOUT|BUTTON|BOOKMARK|FILE)(?::\s*([^\]]{0,300}))?\]/g;
const placeholdersIn = (html: string) => [...html.matchAll(PH)].map((m) => ({ kind: m[1], note: (m[2] ?? "").trim() }));
const KIND_TEXT: Record<string, string> = { IMAGE: "Picture", GALLERY: "Gallery", VIDEO: "Video", AUDIO: "Audio", EMBED: "Embed", CALLOUT: "Call-out", BUTTON: "Button", BOOKMARK: "Link card", FILE: "File" };

const escHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** The body as it will read: a sandboxed page with no scripts. A paragraph that is only a placeholder becomes a labelled box. Colours follow the person's light or dark setting. */
const PREVIEW_CSS = "html{color-scheme:light dark}body{margin:0;padding:1rem 1.25rem;font:1rem/1.65 system-ui,-apple-system,Segoe UI,sans-serif;color:CanvasText;background:Canvas;overflow-wrap:anywhere}h1,h2,h3,h4{line-height:1.25;margin:1.4em 0 .5em}p,ul,ol,blockquote{margin:0 0 1em}img{max-inline-size:100%;block-size:auto}a{color:LinkText}blockquote{margin-inline:0;padding-inline-start:1rem;border-inline-start:3px solid GrayText}.ph{margin:1em 0;padding:.9rem 1rem;border:2px dashed GrayText;border-radius:8px;color:GrayText}.ph b{display:block;margin-block-end:.15rem;font-size:.8rem;letter-spacing:.04em;text-transform:uppercase}";
const previewDoc = (html: string) => {
  const body = html.replace(/<p>\s*\[(IMAGE|GALLERY|VIDEO|AUDIO|EMBED|CALLOUT|BUTTON|BOOKMARK|FILE)(?::\s*([^\]]{0,300}))?\]\s*<\/p>/g, (_m, k: string, note?: string) => `<div class="ph"><b>${KIND_TEXT[k] ?? k} goes here</b>${note ? escHtml(note.trim()) : ""}</div>`);
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: data:"><style>${PREVIEW_CSS}</style><body>${body || "<p>The body is empty.</p>"}`;
};

/** The post creator: describe a post, let the AI write a first draft (title, excerpt, body with marked placeholders), edit it, and save it to Ghost as a draft.
 *  It cannot publish or send anything: that is done on the Ghost site, where the draft is finished. */
export function PostCreatorPage({ site, onClose }: { site: Site; onClose: () => void }) {
  const [brief, setBrief] = useState(""); const [audience, setAudience] = useState(""); const [tone, setTone] = useState(""); const [length, setLength] = useState<"short" | "medium" | "long">("medium");
  const [draft, setDraft] = useState<{ title: string; excerpt: string; html: string } | null>(null);
  const [refsOpen, setRefsOpen] = useState(false); const [refKind, setRefKind] = useState<"posts" | "pages">("posts"); const [refQ, setRefQ] = useState(""); const [refList, setRefList] = useState<RefItem[] | null>(null); const [refErr, setRefErr] = useState(""); const [picked, setPicked] = useState<Ref[]>([]);
  const [usedRefs, setUsedRefs] = useState<{ title: string; url: string }[]>([]); const [skipped, setSkipped] = useState<string[]>([]);
  useEffect(() => { // the site's posts and pages, once the section is opened and whenever the search changes
    if (!refsOpen) return; let live = true;
    const t = setTimeout(() => { api.get<{ items: RefItem[] }>(`/api/sites/${site.id}/post-draft/references?kind=${refKind}&q=${encodeURIComponent(refQ)}`).then((r) => { if (live) { setRefList(r.items); setRefErr(""); } }).catch((e) => { if (live) setRefErr((e as Error).message); }); }, refQ ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [refsOpen, refKind, refQ, site.id]);
  const isPicked = (kind: string, id: string) => picked.some((r) => r.kind === kind && r.id === id);
  const toggle = (it: RefItem) => setPicked((p) => (isPicked(refKind, it.id) ? p.filter((r) => !(r.kind === refKind && r.id === it.id)) : p.length >= MAX_REFS ? p : [...p, { kind: refKind, id: it.id, title: it.title }]));
  const [web, setWeb] = useState<{ enabled: boolean; max: number } | null>(null); const [webQ, setWebQ] = useState(""); const [webFound, setWebFound] = useState<{ title: string; url: string; description: string; sig: string }[] | null>(null); const [webPicked, setWebPicked] = useState<{ title: string; url: string; sig: string }[]>([]); const [webBusy, setWebBusy] = useState(false); const [webErr, setWebErr] = useState(""); const [webUrl, setWebUrl] = useState("");
  useEffect(() => { api.get<{ enabled: boolean; max: number }>(`/api/sites/${site.id}/post-draft/research`).then(setWeb).catch(() => setWeb({ enabled: false, max: 0 })); }, [site.id]);
  const searchWeb = async () => { setWebBusy(true); setWebErr(""); try { setWebFound((await api.post<{ results: { title: string; url: string; description: string; sig: string }[] }>(`/api/sites/${site.id}/post-draft/research`, { query: webQ })).results); } catch (e) { setWebErr((e as Error).message); } setWebBusy(false); };
  const addWebUrl = async () => {
    setWebBusy(true); setWebErr("");
    try {
      const { result } = await api.post<{ result: { title: string; url: string; sig: string } }>(`/api/sites/${site.id}/post-draft/research/url`, { url: webUrl });
      if (webPicked.some((x) => x.url === result.url)) setWebErr("That page is already chosen");
      else if (webPicked.length >= (web?.max ?? 0)) setWebErr(`You can choose at most ${web?.max ?? 0} web pages. Remove one first`);
      else { setWebPicked((p) => [...p, result]); setWebUrl(""); }
    } catch (e) { setWebErr((e as Error).message); }
    setWebBusy(false);
  };
  const toggleWeb = (r: { title: string; url: string; sig: string }) => setWebPicked((p) => (p.some((x) => x.url === r.url) ? p.filter((x) => x.url !== r.url) : p.length >= (web?.max ?? 0) ? p : [...p, { title: r.title, url: r.url, sig: r.sig }]));
  const [bodyView, setBodyView] = useState<"preview" | "html">("preview");
  const [busy, setBusy] = useState<"" | "write" | "save">(""); const [err, setErr] = useState(""); const [saved, setSaved] = useState<Saved | null>(null);

  const write = async () => {
    setBusy("write"); setErr("");
    try { const r = await api.post<{ draft: Draft; references: { title: string; url: string }[]; skipped: string[] }>(`/api/sites/${site.id}/post-draft/generate`, { brief, ...(audience.trim() ? { audience } : {}), ...(tone.trim() ? { tone } : {}), length, references: picked.map(({ kind, id }) => ({ kind, id })), web: webPicked.map(({ url, sig }) => ({ url, sig })) }); setDraft({ title: r.draft.title, excerpt: r.draft.excerpt, html: r.draft.html }); setUsedRefs(r.references); setSkipped(r.skipped); }
    catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const save = async () => {
    if (!draft) return; setBusy("save"); setErr("");
    try { setSaved(await api.post<Saved>(`/api/sites/${site.id}/post-draft`, draft)); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const reset = () => { setBrief(""); setDraft(null); setSaved(null); setErr(""); setPicked([]); setUsedRefs([]); setSkipped([]); };
  const ph = draft ? placeholdersIn(draft.html) : [];

  return (
    <section className="postcreator" aria-label={`New post for ${site.name}`}>
      <div><Button variant="ghost" onClick={onClose}>← Back to sites</Button></div>
      <h2>New post — {site.name}</h2>
      <p className="muted small">Creates a <b>draft</b> on {site.name}. It is not published and no email is sent. Publish it, or send it as a newsletter, from Ghost when it is ready.</p>
      {saved ? <>
        <Banner tone="warn" role="status"><span><b>Draft saved to Ghost.</b> “{saved.title}” is a draft{saved.placeholders ? ` with ${saved.placeholders} placeholder${saved.placeholders === 1 ? "" : "s"} to fill in` : ""}.{saved.removed?.length ? ` Unsupported markup was removed: ${saved.removed.join(", ")}.` : ""} Open it in Ghost to add pictures and other elements, edit the text, and publish.</span></Banner>
        <div className="row"><a className="ui-btn ui-btn--primary ui-btn--md" href={saved.editUrl} target="_blank" rel="noreferrer noopener">Open the draft in Ghost ↗</a><Button onClick={reset}>Write another</Button><Button onClick={onClose}>Back to sites</Button></div>
      </> : <>
        {!draft && <>
          <Field label="What is the post about?" hint="A sentence or two is enough: the topic, the point you want to make, anything it must mention." required>
            {(p) => <textarea {...p} rows={4} maxLength={4000} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="A beginner's guide to reading your garden soil, ending with when to call in a lab test" />}
          </Field>
          <div className="pc-grid">
            <Field label="Who is it for?">{(p) => <input {...p} maxLength={200} value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="New allotment holders" />}</Field>
            <Field label="Tone">{(p) => <input {...p} maxLength={100} value={tone} onChange={(e) => setTone(e.target.value)} placeholder="Friendly, practical" />}</Field>
            <Field label="Length">{(p) => <select {...p} value={length} onChange={(e) => setLength(e.target.value as typeof length)}><option value="short">Short (about 300 words)</option><option value="medium">Medium (about 600 words)</option><option value="long">Long (about 1,000 words)</option></select>}</Field>
          </div>
          <details className="pc-refs" open={refsOpen} onToggle={(e) => setRefsOpen((e.currentTarget as HTMLDetailsElement).open)}>
            <summary>Use posts or pages from {site.name} as reference{picked.length ? ` (${picked.length} chosen)` : ""}</summary>
            <p className="muted small">The AI reads them to match your voice, avoid repeating what is already said, and link to them. Their text goes to your AI model, nothing else leaves. Up to {MAX_REFS}.</p>
            <div className="row"><select aria-label="Posts or pages" value={refKind} onChange={(e) => { setRefKind(e.target.value as typeof refKind); setRefList(null); }}><option value="posts">Posts</option><option value="pages">Pages</option></select>
              <input type="search" aria-label="Search by title" placeholder="Search by title" value={refQ} onChange={(e) => setRefQ(e.target.value)} /></div>
            {picked.length > 0 && <ul className="pc-picked" aria-label="Chosen references">{picked.map((r) => <li key={r.kind + r.id}>{r.title || r.id} <Button size="sm" variant="ghost" aria-label={`Remove ${r.title || r.id}`} onClick={() => setPicked(picked.filter((x) => x !== r))}>Remove</Button></li>)}</ul>}
            {refErr && <p className="error" role="alert">{refErr}</p>}
            {!refErr && refList === null && <p className="muted small" role="status">Loading…</p>}
            {refList && <ul className="pc-reflist" aria-label={refKind === "posts" ? "Posts on the site" : "Pages on the site"}>{refList.map((it) => <li key={it.id}><label className="inline"><input type="checkbox" checked={isPicked(refKind, it.id)} disabled={!isPicked(refKind, it.id) && picked.length >= MAX_REFS} onChange={() => toggle(it)} /> {it.title || it.id} <span className="muted small">{it.status === "published" ? "" : it.status}</span></label></li>)}
              {!refList.length && <li className="muted small">{refQ ? "Nothing matches." : "Nothing here yet."}</li>}</ul>}
          </details>
          {web?.enabled && <details className="pc-refs">
            <summary>Look up background on the web{webPicked.length ? ` (${webPicked.length} chosen)` : ""}</summary>
            <p className="muted small">Your Firecrawl server searches the web and reads the pages you choose or paste (up to {web.max}). Their text goes to your AI model as background. The draft may link only to pages you chose.</p>
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (webQ.trim().length >= 3) void searchWeb(); }}><input type="search" aria-label="Search the web" placeholder="What should the AI know more about?" value={webQ} onChange={(e) => setWebQ(e.target.value)} /><Button type="submit" disabled={webBusy || webQ.trim().length < 3}>{webBusy ? "Searching…" : "Search"}</Button></form>
            <form className="row pc-addurl" onSubmit={(e) => { e.preventDefault(); if (webUrl.trim().length >= 4) void addWebUrl(); }}><input type="url" aria-label="Web page address" placeholder="Or paste a page address, such as https://…" value={webUrl} onChange={(e) => setWebUrl(e.target.value)} /><Button type="submit" disabled={webBusy || webUrl.trim().length < 4}>Add page</Button></form>
            {webErr && <p className="error" role="alert">{webErr}</p>}
            {webPicked.length > 0 && <ul className="pc-picked" aria-label="Chosen web pages">{webPicked.map((r) => <li key={r.url}><span className="pc-pickedname" title={r.url}>{r.title}</span> <Button size="sm" variant="ghost" aria-label={`Remove ${r.title}`} onClick={() => toggleWeb(r)}>Remove</Button></li>)}</ul>}
            {webFound && <ul className="pc-reflist" aria-label="Web results">{webFound.map((r) => <li key={r.url}><label className="inline"><input type="checkbox" checked={webPicked.some((x) => x.url === r.url)} disabled={!webPicked.some((x) => x.url === r.url) && webPicked.length >= web.max} onChange={() => toggleWeb(r)} /> {r.title} <span className="muted small">{new URL(r.url).hostname}</span></label></li>)}{!webFound.length && <li className="muted small">Nothing found.</li>}</ul>}
          </details>}
        </>}
        {draft && <>
          {(usedRefs.length > 0 || skipped.length > 0) && <p className="muted small" role="status">{usedRefs.length > 0 && <>Written with reference to {usedRefs.map((r) => r.title).join(", ")}. Links to them are kept; any other link was removed.</>}{skipped.length > 0 && <> Could not read: {skipped.join(", ")}.</>}</p>}
          <Field label="Title" required>{(p) => <input {...p} maxLength={255} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}</Field>
          <Field label="Excerpt" hint={`${draft.excerpt.length} of ${EXCERPT_MAX} characters. Shown under the title and in search and social previews.`} error={draft.excerpt.length > EXCERPT_MAX ? `Shorten the excerpt by ${draft.excerpt.length - EXCERPT_MAX} characters` : undefined}>
            {(p) => <textarea {...p} rows={2} value={draft.excerpt} onChange={(e) => setDraft({ ...draft, excerpt: e.target.value })} />}
          </Field>
          <Field label="Body" hint="Dashed boxes are placeholders: they become real pictures, videos and other elements when you finish the post in Ghost. Use Edit HTML to change the text.">
            {(p) => <>
              <Tabs variant="segmented" label="Body view" value={bodyView} onChange={setBodyView} items={[{ id: "preview", label: "Preview" }, { id: "html", label: "Edit HTML" }]} />
              {bodyView === "preview"
                ? <iframe id={p.id} className="pc-preview" title="Body preview" sandbox="" srcDoc={previewDoc(draft.html)} />
                : <textarea {...p} className="pc-body" rows={14} spellCheck value={draft.html} onChange={(e) => setDraft({ ...draft, html: e.target.value })} />}
            </>}
          </Field>
          <div className="pc-ph"><b>{ph.length ? `${ph.length} placeholder${ph.length === 1 ? "" : "s"} to fill in Ghost` : "No placeholders in the body"}</b>
            {ph.length > 0 && <ul>{ph.map((x, i) => <li key={i}><span className="pc-kind">{KIND_TEXT[x.kind] ?? x.kind}</span> {x.note || <span className="muted">no note</span>}</li>)}</ul>}</div>
        </>}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="row">
          {!draft ? <Button variant="primary" busy={busy === "write"} disabled={brief.trim().length < 10 || !!busy} disabledReason="Describe the post in at least a sentence" onClick={write}>{busy === "write" ? "Writing…" : "Write a draft with AI"}</Button>
            : <><Button variant="primary" busy={busy === "save"} disabled={!draft.title.trim() || draft.excerpt.length > EXCERPT_MAX || !!busy} onClick={save}>Save as draft in Ghost</Button>
              <Button disabled={!!busy} busy={busy === "write"} onClick={write}>Write again</Button><Button disabled={!!busy} onClick={() => setDraft(null)}>Change the brief</Button></>}
          <Button onClick={onClose}>Cancel</Button>
        </div>
        {busy === "write" && <p className="muted small" role="status">The model can take up to a minute for a long post.</p>}
      </>}
    </section>
  );
}
