import { type FieldInfo, type ThemeView, api } from "../api.ts";
import { useState, useEffect } from "react";
import { Modal, ToolPanel, Loading, confirmDialog, Banner, EmptyState, Button, EmptyRow, Tabs } from "../ui/index.ts";
import { ArrayEditor } from "./SettingsPanel.tsx";

const LINK_FIELD = (key: string): FieldInfo => ({ key, kind: "json", value: [], item: { fields: [{ key: "label", kind: "string", value: "" }, { key: "url", kind: "string", value: "" }, { key: "dropdown", kind: "boolean", value: false }], blank: { label: "", url: "", dropdown: false }, max: 30 } });
const REDIRECT_FIELD: FieldInfo = { key: "redirects", kind: "json", value: [], item: { fields: [{ key: "from", kind: "string", value: "" }, { key: "to", kind: "string", value: "" }, { key: "permanent", kind: "boolean", value: true }], blank: { from: "/", to: "/", permanent: true }, max: 500 } };

export function SiteModal({ theme, siteId, onClose, onSave }: { theme: ThemeView["theme"]; siteId: string | null; onClose: () => void; onSave: (cmds: unknown[]) => Promise<void> }) {
  const [managed, setManaged] = useState(!!(theme as any).menu);
  const [nav, setNav] = useState<any[]>((theme as any).menu?.navigation ?? []);
  const [sec, setSec] = useState<any[]>((theme as any).menu?.secondary ?? []); const [marker, setMarker] = useState<string>((theme as any).menu?.marker ?? "-");
  const [reds, setReds] = useState<any[]>((theme as any).redirects ?? []);
  const [gen, setGen] = useState(0); const [err, setErr] = useState("");
  const load = async () => { try { const m = await api.get<{ navigation: any[]; secondary: any[]; marker?: string }>(`/api/sites/${siteId}/menu`); setNav(m.navigation); setSec(m.secondary); if (m.marker) setMarker(m.marker); setManaged(true); setGen((g) => g + 1); } catch (e) { setErr((e as Error).message); } };
  return (
    <Modal label="Menu & redirects" onClose={onClose}>
      <h2>Menu & redirects</h2>
      <p className="muted small">Saved with the theme and pushed to Ghost when you deploy.</p>
      <h3>Navigation</h3>
      <label className="check"><input type="checkbox" checked={managed} onChange={(e) => setManaged(e.target.checked)} /> Manage the Ghost menu from this theme</label>
      {managed && <>
        {siteId && <Button onClick={load}>Load current menu from Ghost</Button>}
        <ArrayEditor key={"n" + gen} f={LINK_FIELD("navigation")} value={nav} label="Menu links" onCommit={(v) => setNav(v as any[])} />
        <ArrayEditor key={"s" + gen} f={LINK_FIELD("secondary")} value={sec} label="Footer links" onCommit={(v) => setSec(v as any[])} />
        <label>Dropdown prefix in Ghost<select value={marker} onChange={(e) => setMarker(e.target.value)} aria-label="Dropdown prefix"><option value="-">- Name</option><option value={">"}>&gt; Name</option><option value="|">| Name</option></select></label>
        <p className="muted small">A link typed without https:// gets it added. A link marked <b>dropdown</b> opens under the link above it (one level). It is saved to Ghost with the prefix chosen here; the theme understands <code>&gt;</code>, <code>|</code> and <code>-</code> whichever you or your team type in Ghost Admin.</p></>}
      <h3>Redirects</h3>
      <ArrayEditor f={REDIRECT_FIELD} value={reds} label="Redirects" onCommit={(v) => setReds(v as any[])} />
      <p className="muted small">Paths like /old-page/ → /new-page/. Skipped on deploy when empty.</p>
      {err && <p className="error">{err}</p>}
      <div className="row"><Button variant="primary" onClick={async () => {
        setErr(""); try { await onSave([managed ? { op: "setMenu", navigation: nav, secondary: sec, marker } : { op: "clearMenu" }, { op: "setRedirects", redirects: reds }]); } catch (e) { setErr((e as Error).message); }
      }}>Save</Button><Button onClick={onClose}>Cancel</Button></div>
    </Modal>
  );
}

const GS_FIELDS: { key: string; label: string; kind?: "color" | "code" }[] = [
  { key: "title", label: "Site title" }, { key: "description", label: "Description" }, { key: "accent_color", label: "Accent colour", kind: "color" },
  { key: "twitter", label: "X / Twitter handle" }, { key: "facebook", label: "Facebook page name" },
  { key: "codeinjection_head", label: "Code injection — head", kind: "code" }, { key: "codeinjection_foot", label: "Code injection — footer", kind: "code" },
];
export function GhostSettingsModal({ siteId, onClose, onDone }: { siteId: string; onClose: () => void; onDone: (m: string) => void }) {
  const [v, setV] = useState<Record<string, string> | null>(null); const [orig, setOrig] = useState<Record<string, string>>({}); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { api.get<Record<string, string>>(`/api/sites/${siteId}/ghost-settings`).then((r) => { setV(r); setOrig(r); }).catch((e) => setErr(e.message)); }, [siteId]);
  const changed = v ? Object.keys(v).filter((k) => v[k] !== orig[k]) : [];
  return (
    <Modal label="Ghost settings" onClose={onClose}>
      <h2>Ghost settings</h2><p className="muted small">Saved straight to your Ghost site (not part of the theme).</p>
      {!v && !err && <Loading>Loading from Ghost…</Loading>}
      {v && GS_FIELDS.map((f) => <label key={f.key}>{f.label}
        {f.kind === "code" ? <textarea rows={4} spellCheck={false} value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
          : f.kind === "color" ? <input type="color" value={/^#[0-9a-f]{6}$/i.test(v[f.key]) ? v[f.key] : "#000000"} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
          : <input value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}</label>)}
      {v && <SampleContent siteId={siteId} onDone={onDone} />}
      {v && <GhostImages siteId={siteId} values={v} onChange={(k, url) => { setV({ ...v, [k]: url }); setOrig({ ...orig, [k]: url }); }} />}
      {err && <p className="error">{err}</p>}
      <div className="row"><Button variant="primary" disabled={!v || !changed.length || busy} onClick={async () => {
        setBusy(true); setErr("");
        try { await api.put(`/api/sites/${siteId}/ghost-settings`, Object.fromEntries(changed.map((k) => [k, v![k]]))); onDone(`Saved ${changed.length} setting(s) to Ghost`); onClose(); } catch (e) { setErr((e as Error).message); }
        setBusy(false);
      }}>{busy ? "Saving…" : `Save${changed.length ? ` (${changed.length})` : ""}`}</Button><Button onClick={onClose}>Cancel</Button></div>
    </Modal>
  );
}

const IMG_ROWS: { kind: "icon" | "logo" | "cover"; key: string; label: string; hint: string }[] = [
  { kind: "icon", key: "icon", label: "Publication icon", hint: "Square PNG/JPEG, 512×512 or larger. Used for favicons." },
  { kind: "logo", key: "logo", label: "Logo", hint: "Shown in the header." },
  { kind: "cover", key: "cover_image", label: "Cover image", hint: "Social sharing / banner." },
];
function GhostImages({ siteId, values, onChange }: { siteId: string; values: Record<string, string>; onChange: (key: string, url: string) => void }) {
  const [busy, setBusy] = useState(""); const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const up = async (r: (typeof IMG_ROWS)[number], file: File) => {
    setBusy(r.kind); setNote(null);
    try { const x = await api.postFile<{ url: string; width: number; height: number; warnings: string[] }>(`/api/sites/${siteId}/ghost-images/${r.kind}`, file); onChange(r.key, x.url); setNote({ ok: !x.warnings.length, text: x.warnings[0] ?? `${r.label} updated (${x.width}×${x.height}).` }); }
    catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy("");
  };
  const del = async (r: (typeof IMG_ROWS)[number]) => { setBusy(r.kind); setNote(null); try { await api.del(`/api/sites/${siteId}/ghost-images/${r.kind}`); onChange(r.key, ""); setNote({ ok: true, text: `${r.label} removed.` }); } catch (e) { setNote({ ok: false, text: (e as Error).message }); } setBusy(""); };
  return (
    <fieldset className="gimgs"><legend>Images</legend>
      {IMG_ROWS.map((r) => (
        <div key={r.kind} className="gimg">
          <span className="gthumb">{values[r.key] ? <img src={values[r.key]} alt={`${r.label} preview`} /> : <span className="muted small">none</span>}</span>
          <span className="ginfo"><b>{r.label}</b><span className="muted small">{r.hint}</span></span>
          <label className="btn filebtn">{busy === r.kind ? "Working…" : values[r.key] ? "Replace" : "Upload"}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" disabled={!!busy} aria-label={`Upload ${r.label}`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void up(r, f); }} /></label>
          {values[r.key] && <Button variant="danger" disabled={!!busy} onClick={() => del(r)}>Remove</Button>}
        </div>))}
      {note && <p className={note.ok ? "okmsg small" : "error small"} role="status">{note.text}</p>}
    </fieldset>
  );
}

function SampleContent({ siteId, onDone }: { siteId: string; onDone: (m: string) => void }) {
  const [count, setCount] = useState<number | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const load = () => api.get<{ count: number }>(`/api/sites/${siteId}/sample-content`).then((r) => setCount(r.count)).catch((e) => setErr(e.message));
  useEffect(() => { void load(); }, [siteId]);
  const add = async () => { setBusy(true); setErr(""); try { const r = await api.post<{ created: number }>(`/api/sites/${siteId}/sample-content`, { count: 6 }); onDone(`Added ${r.created} sample posts`); await load(); } catch (e) { setErr((e as Error).message); await load(); } setBusy(false); };
  const remove = async () => { if (!(await confirmDialog({ message: "Remove all sample posts and their demo tags from the site? Your own posts are not touched.", confirmLabel: "Remove", danger: true }))) return; setBusy(true); setErr(""); try { const r = await api.del<{ removed: number }>(`/api/sites/${siteId}/sample-content`); onDone(`Removed ${r.removed} sample posts`); await load(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  return (
    <fieldset className="gimgs"><legend>Sample content</legend>
      <p className="muted small">Fill the site with demo posts to judge every page of your theme, then remove them in one click. Nobody is emailed.</p>
      <div className="row wrap"><span className="small">{count === null ? "Checking…" : count ? `${count} sample posts on the site` : "No sample posts"}</span>
        <Button disabled={busy || count === null || count > 0} onClick={add}>Add sample posts</Button><Button variant="danger" disabled={busy || !count} onClick={remove}>Remove sample posts</Button></div>
      {err && <p className="error small" role="status">{err}</p>}
    </fieldset>
  );
}

type FormRow = { formId: string; sectionId: string; type: string; title: string; count: number; spam: number; unconfirmed?: number; optin?: "ok" | "no_mail" | "no_public_url" };
type Sub = { id: string; data: Record<string, string>; position: number | null; memberStatus: string | null; created: number; reason?: string | null };
const SPAM_REASON: Record<string, string> = { too_fast: "Sent too fast", no_token: "No time check", bad_token: "Invalid time check", links: "Too many links", duplicate: "Repeated entry", manual: "Marked by you" };
const MEMBER_LABEL: Record<string, string> = { created: "Added to Ghost", exists: "Already a member", failed: "Ghost failed", no_site: "No site linked", pending: "Pending", unconfirmed: "Waiting for email confirmation", confirming: "Confirming" };
/** A long entry value: two lines by default, "Show more" reveals all of it, and a copy button. */
function LongText({ id, text, open, onToggle }: { id: string; text: string; open: boolean; onToggle: () => void }) {
  const [copied, setCopied] = useState(false);
  const shown = text.replace(/\s*\n\s*\n\s*/g, "\n").trim(); // blank lines between paragraphs are only collapsed for display; copy keeps the original
  const long = text.length > 110 || shown.includes("\n");
  return <div className="longtext">
    <div className={open ? "lt-body" : "lt-body lt-clamp"} id={`lt-${id}`}>{shown}</div>
    {long && <span className="lt-acts">
      <Button size="sm" variant="link" aria-expanded={open} aria-controls={`lt-${id}`} onClick={onToggle}>{open ? "Show less" : "Show more"}</Button>
      <Button size="sm" variant="ghost" iconOnly={copied ? "check" : "copy"} aria-label="Copy message" title="Copy message" onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }} />
    </span>}
  </div>;
}
export function FormsPanel({ themeId, onClose }: { themeId: string; onClose: () => void }) {
  const [forms, setForms] = useState<FormRow[] | null>(null); const [cfg, setCfg] = useState<{ publicUrl: string | null } | null>(null);
  const [open, setOpen] = useState<string>(""); const [view, setView] = useState<"ok" | "spam">("ok"); const [subs, setSubs] = useState<{ total: number; spam: number; items: Sub[]; fields: { name: string; label: string }[] } | null>(null); const [err, setErr] = useState(""); const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const show = async (id: string, v: "ok" | "spam" = view) => { setOpen(id); setView(v); setSubs(null); try { setSubs(await api.get(`/api/forms/${id}/submissions?limit=200${v === "spam" ? "&status=spam" : ""}`)); } catch (e) { setErr((e as Error).message); } };
  const load = async () => { try { const f = await api.get<FormRow[]>(`/api/themes/${themeId}/forms`); setForms(f); setCfg(await api.get("/api/config")); return f; } catch (e) { setErr((e as Error).message); return null; } };
  useEffect(() => { void load().then((f) => { if (f?.length === 1) void show(f[0].formId); }); }, [themeId]);
  const isWl = forms?.find((f) => f.formId === open)?.type === "waitlist";
  // The field that holds the longest text (a message) gets the spare width and a clamp; short fields size to their content.
  const longField = subs?.fields.map((f) => ({ n: f.name, max: Math.max(0, ...subs.items.map((r) => (r.data[f.name] ?? "").length)) })).filter((x) => x.max > 60).sort((a, b) => b.max - a.max)[0]?.n;
  return (
    <ToolPanel label="Forms & signups" className="forms" onClose={onClose}
      intro={<>{cfg && !cfg.publicUrl && <Banner tone="warn" role="alert">Forms work in this preview, but on your deployed Ghost site they can only reach this editor if it has a public address. Set <code>VESTMENT_PUBLIC_URL</code> (for example <code>https://editor.example.com</code>) and deploy again.</Banner>}
        <p className="muted small tp-oneline">You can try a form right in the editor's preview. Those submissions are real and appear here; delete them before you launch.</p></>}>
      {err && <p className="error">{err}</p>}
      {forms && !forms.length && <EmptyState>This theme has no forms yet. Add a <b>Form</b>, <b>Contact</b> or <b>Waitlist</b> section from the library.</EmptyState>}
      {!!forms?.length && <div className={`tp-cols${forms.length === 1 ? " tp-one" : ""}`}>
        <ul className="list tp-side">{forms.map((f) => (
          <li key={f.formId}><b>{f.title || f.type}</b><span className="muted">{f.type} · {f.count} {f.type === "waitlist" ? "signups" : "submissions"}{!!f.unconfirmed && ` · ${f.unconfirmed} unconfirmed`}{f.spam > 0 && ` · ${f.spam} spam`}</span>
            {f.optin === "no_mail" && <Banner tone="warn" role="alert">Signups are turned away: a waitlist sends a confirmation email, and no mail server is set up for this site. Add one under Notifications.</Banner>}
            {f.optin === "no_public_url" && <Banner tone="warn" role="alert">Signups are turned away: the confirmation link needs this editor's public address. Set <code>VESTMENT_PUBLIC_URL</code>.</Banner>}
            <Button aria-pressed={open === f.formId} onClick={() => show(f.formId)}>View</Button>
            <a className="btn" href={`/api/forms/${f.formId}/export.csv`} download>CSV</a></li>))}</ul>
        <div className="subs">
          {!open && <p className="muted">Choose a form to see its entries.</p>}
          {open && !subs && <Loading>Loading entries…</Loading>}
          {open && subs && <>
            <div className="subs-bar">
              <Tabs label="Entries or spam" items={[{ id: "ok", label: "Entries" }, { id: "spam", label: `Spam (${subs.spam})` }] as const} value={view} onChange={(v) => void show(open, v)} />
              <span className="sp" />
              <span className="muted small">{subs.total} total{subs.total > subs.items.length ? ` · latest ${subs.items.length}, CSV has all` : ""}</span>
              {view === "spam" && subs.total > 0 && <Button size="sm" variant="danger" icon="trash-2" onClick={async () => { if (await confirmDialog({ message: `Delete all ${subs.total} spam entries? This cannot be undone.`, confirmLabel: "Delete all spam", danger: true })) { await api.del(`/api/forms/${open}/spam`); await show(open); await load(); } }}>Delete all spam</Button>}
              {view === "ok" && subs.total > 0 && <Button size="sm" variant="danger" icon="trash-2" onClick={async () => { if (await confirmDialog({ message: `Delete all ${subs.total} entries${subs.spam ? " and everything in the spam folder" : ""}? This cannot be undone.`, confirmLabel: "Delete all", danger: true })) { await api.del(`/api/forms/${open}/submissions`); await show(open); await load(); } }}>Delete all entries</Button>}
            </div>
            {view === "spam" && <p className="muted small subs-note" title="Flagged by the automatic checks and kept, not deleted. Restore an entry to move it back. Spam is removed first when a form fills up.">Flagged by the automatic checks and kept, not deleted. Restore an entry to move it back. Spam is removed first when a form fills up.</p>}
            <div className="tablewrap"><table className="gb-sub"><thead><tr><th>When</th>{isWl && <><th>#</th><th>Ghost</th></>}{view === "spam" && <th>Why</th>}{subs.fields.map((f) => <th key={f.name} className={f.name === longField ? "msg" : undefined}>{f.label}</th>)}<th><span className="ui-sr">Actions</span></th></tr></thead>
              <tbody>{subs.items.map((r) => {
                const act = async (fn: () => Promise<unknown>) => { await fn(); await show(open); await load(); };
                const when = new Date(r.created);
                return (
                <tr key={r.id} className={expanded.has(r.id) ? "is-open" : undefined}><td className="nw when" title={when.toLocaleString()}>{when.toLocaleString(undefined, { month: "short", day: "numeric", ...(when.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }), hour: "numeric", minute: "2-digit" })}</td>{isWl && <><td className="nw wl">{r.position}</td><td className="nw wl">{MEMBER_LABEL[r.memberStatus ?? ""] ?? r.memberStatus}</td></>}
                  {view === "spam" && <td className="nw why">{SPAM_REASON[r.reason ?? ""] ?? r.reason}</td>}
                  {subs.fields.map((f) => f.name === longField
                    ? <td key={f.name} className="msg"><LongText id={r.id} text={r.data[f.name] ?? ""} open={expanded.has(r.id)} onToggle={() => setExpanded((x) => { const n = new Set(x); if (!n.delete(r.id)) n.add(r.id); return n; })} /></td>
                    : <td key={f.name} className="nw clip" title={r.data[f.name]}>{r.data[f.name]}</td>)}
                  <td className="sub-acts"><span className="row-acts">
                    {view === "spam"
                      ? <Button size="sm" iconOnly="undo-2" aria-label="Not spam" title="Not spam: move back to entries" onClick={() => act(() => api.post(`/api/forms/${open}/submissions/${r.id}/not-spam`, {}))} />
                      : <Button size="sm" iconOnly="triangle-alert" aria-label="Mark as spam" title="Mark as spam" onClick={() => act(() => api.post(`/api/forms/${open}/submissions/${r.id}/spam`, {}))} />}
                    <Button size="sm" variant="danger" iconOnly="trash-2" aria-label="Delete entry" title="Delete entry" onClick={() => act(() => api.del(`/api/forms/${open}/submissions/${r.id}`))} />
                  </span></td></tr>); })}
                {!subs.items.length && <EmptyRow colSpan={9}>{view === "spam" ? "No spam." : "Nothing yet."}</EmptyRow>}</tbody></table></div>
          </>}
        </div>
      </div>}
    </ToolPanel>
  );
}

export function StringsModal({ strings, onClose, onSave }: { strings: Record<string, string>; onClose: () => void; onSave: (cmds: unknown[]) => Promise<void> }) {
  const [defaults, setDefaults] = useState<Record<string, string>>({}); const [vals, setVals] = useState<Record<string, string>>({ ...strings });
  useEffect(() => { api.get<Record<string, string>>("/api/strings").then(setDefaults).catch(() => {}); }, []);
  const changed = Object.keys(defaults).filter((k) => (vals[k] ?? "") !== (strings[k] ?? ""));
  return (
    <Modal label="Words visitors see" onClose={onClose}>
      <h2>Words visitors see</h2>
      <p className="muted small">Translate or reword the interface text your theme shows (buttons, labels, messages). Leave a box empty to use the default. For right-to-left languages, turn on “Right-to-left” under Design system → Dark mode &amp; direction.</p>
      <div className="strs">{Object.entries(defaults).map(([k, d]) => (
        <label key={k}><span>{d}</span><input value={vals[k] ?? ""} placeholder={d} dir="auto" onChange={(e) => setVals({ ...vals, [k]: e.target.value })} /></label>))}</div>
      <div className="row"><Button variant="primary" disabled={!changed.length} onClick={() => onSave(changed.map((k) => ({ op: "setString", key: k, value: vals[k] ?? "" })))}>Save{changed.length ? ` (${changed.length})` : ""}</Button><Button onClick={onClose}>Cancel</Button></div>
    </Modal>
  );
}
