import { type Site, api } from "../api.ts";
import { useState } from "react";
import { Modal, Banner, Button, Field } from "../ui/index.ts";

type Draft = { title: string; excerpt: string; html: string; placeholders: { kind: string; note: string }[] };
type Saved = { id: string; status: "draft"; title: string; editUrl: string; placeholders: number };
const EXCERPT_MAX = 300;
const PH = /\[(IMAGE|GALLERY|VIDEO|AUDIO|EMBED|CALLOUT|BUTTON|BOOKMARK|FILE)(?::\s*([^\]]{0,300}))?\]/g;
const placeholdersIn = (html: string) => [...html.matchAll(PH)].map((m) => ({ kind: m[1], note: (m[2] ?? "").trim() }));
const KIND_TEXT: Record<string, string> = { IMAGE: "Picture", GALLERY: "Gallery", VIDEO: "Video", AUDIO: "Audio", EMBED: "Embed", CALLOUT: "Call-out", BUTTON: "Button", BOOKMARK: "Link card", FILE: "File" };

/** The post creator: describe a post, let the AI write a first draft (title, excerpt, body with marked placeholders), edit it, and save it to Ghost as a draft.
 *  It cannot publish or send anything: that is done on the Ghost site, where the draft is finished. */
export function PostCreatorModal({ site, onClose }: { site: Site; onClose: () => void }) {
  const [brief, setBrief] = useState(""); const [audience, setAudience] = useState(""); const [tone, setTone] = useState(""); const [length, setLength] = useState<"short" | "medium" | "long">("medium");
  const [draft, setDraft] = useState<{ title: string; excerpt: string; html: string } | null>(null);
  const [busy, setBusy] = useState<"" | "write" | "save">(""); const [err, setErr] = useState(""); const [saved, setSaved] = useState<Saved | null>(null);

  const write = async () => {
    setBusy("write"); setErr("");
    try { const r = await api.post<{ draft: Draft }>(`/api/sites/${site.id}/post-draft/generate`, { brief, ...(audience.trim() ? { audience } : {}), ...(tone.trim() ? { tone } : {}), length }); setDraft({ title: r.draft.title, excerpt: r.draft.excerpt, html: r.draft.html }); }
    catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const save = async () => {
    if (!draft) return; setBusy("save"); setErr("");
    try { setSaved(await api.post<Saved>(`/api/sites/${site.id}/post-draft`, draft)); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const reset = () => { setBrief(""); setDraft(null); setSaved(null); setErr(""); };
  const ph = draft ? placeholdersIn(draft.html) : [];

  return (
    <Modal label={`New post for ${site.name}`} onClose={onClose} size="lg" className="postcreator">
      <h2>New post — {site.name}</h2>
      <p className="muted small">Creates a <b>draft</b> on {site.name}. It is not published and no email is sent. Publish it, or send it as a newsletter, from Ghost when it is ready.</p>
      {saved ? <>
        <Banner tone="warn" role="status"><span><b>Draft saved to Ghost.</b> “{saved.title}” is a draft{saved.placeholders ? ` with ${saved.placeholders} placeholder${saved.placeholders === 1 ? "" : "s"} to fill in` : ""}. Open it in Ghost to add pictures and other elements, edit the text, and publish.</span></Banner>
        <div className="row"><a className="ui-btn ui-btn--primary ui-btn--md" href={saved.editUrl} target="_blank" rel="noreferrer noopener">Open the draft in Ghost ↗</a><Button onClick={reset}>Write another</Button><Button onClick={onClose}>Close</Button></div>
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
        </>}
        {draft && <>
          <Field label="Title" required>{(p) => <input {...p} maxLength={255} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}</Field>
          <Field label="Excerpt" hint={`${draft.excerpt.length} of ${EXCERPT_MAX} characters. Shown under the title and in search and social previews.`} error={draft.excerpt.length > EXCERPT_MAX ? `Shorten the excerpt by ${draft.excerpt.length - EXCERPT_MAX} characters` : undefined}>
            {(p) => <textarea {...p} rows={2} value={draft.excerpt} onChange={(e) => setDraft({ ...draft, excerpt: e.target.value })} />}
          </Field>
          <Field label="Body" hint="Simple HTML. Lines like [IMAGE: …] are placeholders: they become real pictures, videos and other elements when you finish the post in Ghost.">
            {(p) => <textarea {...p} className="pc-body" rows={14} spellCheck value={draft.html} onChange={(e) => setDraft({ ...draft, html: e.target.value })} />}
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
    </Modal>
  );
}
