import { useCallback, useEffect, useRef, useState } from "react";
import { api, PAGES, type FieldInfo, type Section, type SectionMeta, type Site, type Step, type ThemeView } from "./api.ts";
import { useToast } from "./App.tsx";

type Selection = { kind: "section"; id: string } | { kind: "design" } | null;
type Report = { ok: boolean; errors: { rule: string }[]; warnings: { rule: string }[]; buildWarnings: string[] };

export function Editor({ themeId, onBack }: { themeId: string; onBack: () => void }) {
  const [view, setView] = useState<ThemeView | null>(null);
  const [meta, setMeta] = useState<SectionMeta[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [page, setPage] = useState<(typeof PAGES)[number]>("home");
  const [sel, setSel] = useState<Selection>({ kind: "design" });
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [report, setReport] = useState<Report | null>(null);
  const [deploy, setDeploy] = useState<{ open: boolean; running: boolean; steps: Step[]; error?: string; siteId: string; activate: boolean }>({ open: false, running: false, steps: [], siteId: "", activate: true });
  const toast = useToast();
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => { void (async () => {
    try {
      const [v, m, s] = await Promise.all([api.get<ThemeView>(`/api/themes/${themeId}`), api.get<SectionMeta[]>("/api/sections"), api.get<Site[]>("/api/sites")]);
      setView(v); setMeta(m); setSites(s); setDeploy((d) => ({ ...d, siteId: v.siteId ?? s[0]?.id ?? "" }));
    } catch (e) { toast.err(e); }
  })(); }, [themeId]);

  const send = useCallback(async (commands: unknown[]) => {
    try { setView(await api.post<ThemeView>(`/api/themes/${themeId}/commands`, { commands })); setReport(null); return true; }
    catch (e) { toast.err(e); return false; }
  }, [themeId]);
  const hist = async (dir: "undo" | "redo") => { try { setView(await api.post<ThemeView>(`/api/themes/${themeId}/${dir}`)); setReport(null); } catch (e) { toast.err(e); } };

  // keyboard: Ctrl/Cmd+Z / Shift+Z (FR-ED-10)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.matches?.("input,textarea,select")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); void hist(e.shiftKey ? "redo" : "undo"); }
    };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h);
  }, [themeId]);

  // click-in-place: clicking a section in the preview selects it
  const onFrameLoad = () => {
    const doc = frame.current?.contentDocument; if (!doc) return;
    doc.addEventListener("click", (e) => {
      const el = (e.target as HTMLElement).closest?.("[data-gb-id]") as HTMLElement | null;
      e.preventDefault();
      if (el?.dataset.gbId) setSel({ kind: "section", id: el.dataset.gbId });
    }, true);
    const style = doc.createElement("style");
    style.textContent = "[data-gb-id]{outline:2px solid transparent;outline-offset:-2px;cursor:pointer}[data-gb-id]:hover{outline-color:rgba(79,70,229,.5)}";
    doc.head.appendChild(style);
  };

  if (!view) return <div className="center">Loading…</div>;
  const t = view.theme;
  const list: Section[] = t.pages[page];
  const allSections = [t.header, t.footer, ...Object.values(t.pages).flat()];
  const selected = sel?.kind === "section" ? allSections.find((s) => s.id === sel.id) : undefined;
  const addable = meta.filter((m) => !m.global && (m.pages.includes("*") || m.pages.includes(page)));

  const validate = async () => { try { setReport(await api.post<Report>(`/api/themes/${themeId}/validate`)); } catch (e) { toast.err(e); } };
  const runDeploy = async () => {
    setDeploy((d) => ({ ...d, running: true, steps: [], error: undefined }));
    try {
      const r = await api.post<{ steps: Step[]; status: string; error?: string }>(`/api/themes/${themeId}/deploy`, { siteId: deploy.siteId || undefined, activate: deploy.activate });
      setDeploy((d) => ({ ...d, running: false, steps: r.steps, error: r.error }));
    } catch (e: any) { setDeploy((d) => ({ ...d, running: false, error: e.message })); }
  };

  return (
    <div className="editor">
      <header className="bar">
        <button onClick={onBack}>← Themes</button>
        <b className="name">{t.name}</b>
        <span className="sp" />
        <button disabled={!view.canUndo} onClick={() => hist("undo")} title="Undo (Ctrl+Z)">↶</button>
        <button disabled={!view.canRedo} onClick={() => hist("redo")} title="Redo (Ctrl+Shift+Z)">↷</button>
        <select value={device} onChange={(e) => setDevice(e.target.value as any)}><option value="desktop">Desktop</option><option value="phone">Phone</option></select>
        <button onClick={validate}>Validate</button>
        <a className="btn" href={`/api/themes/${themeId}/export.zip`} download>Download ZIP</a>
        <button className="primary" onClick={() => setDeploy((d) => ({ ...d, open: true }))}>Deploy</button>
      </header>
      {toast.msg && <div className={toast.msg.err ? "toast err" : "toast"}>{toast.msg.text}</div>}
      {report && (
        <div className={report.ok ? "banner ok" : "banner bad"}>
          {report.ok ? "✓ Passes Ghost's theme validator" : `✗ ${report.errors.length} validator error(s): ${report.errors.map((e) => e.rule).join("; ")}`}
          {report.warnings.length > 0 && <span className="muted"> · {report.warnings.length} warning(s)</span>}
          {report.buildWarnings.map((w) => <div key={w} className="muted small">{w}</div>)}
        </div>
      )}
      <div className="body">
        <aside className="left">
          <label>Page<select value={page} onChange={(e) => { setPage(e.target.value as any); setSel(null); }}>{PAGES.map((p) => <option key={p}>{p}</option>)}</select></label>
          <h3>Global</h3>
          <ul className="sections">
            <SectionRow s={t.header} meta={meta} active={selected?.id === t.header.id} onClick={() => setSel({ kind: "section", id: t.header.id })} />
            <SectionRow s={t.footer} meta={meta} active={selected?.id === t.footer.id} onClick={() => setSel({ kind: "section", id: t.footer.id })} />
          </ul>
          <h3>Sections</h3>
          <ul className="sections">
            {list.map((s, i) => (
              <SectionRow key={s.id} s={s} meta={meta} active={selected?.id === s.id} onClick={() => setSel({ kind: "section", id: s.id })}>
                <button disabled={i === 0} title="Move up" onClick={(e) => { e.stopPropagation(); void send([{ op: "moveSection", page, id: s.id, index: i - 1 }]); }}>↑</button>
                <button disabled={i === list.length - 1} title="Move down" onClick={(e) => { e.stopPropagation(); void send([{ op: "moveSection", page, id: s.id, index: i + 1 }]); }}>↓</button>
                <button title="Duplicate" onClick={(e) => { e.stopPropagation(); void send([{ op: "duplicateSection", page, id: s.id }]); }}>⧉</button>
                <button title="Delete (undo with Ctrl+Z)" onClick={(e) => { e.stopPropagation(); void send([{ op: "removeSection", page, id: s.id }]); }}>✕</button>
              </SectionRow>
            ))}
            {!list.length && <li className="muted">Empty page.</li>}
          </ul>
          <details className="add"><summary>+ Add section</summary>
            {addable.map((m) => <button key={m.type} onClick={async () => { const id = "s_" + crypto.randomUUID().replace(/-/g, "").slice(0, 10); if (await send([{ op: "addSection", page, type: m.type, id }])) setSel({ kind: "section", id }); }}><span title={m.category}>{m.label}</span></button>)}
          </details>
          <button className="link" onClick={() => setSel({ kind: "design" })}>Design system…</button>
        </aside>
        <main className="center-pane">
          <iframe ref={frame} onLoad={onFrameLoad} title="Preview" className={device} sandbox="allow-scripts allow-same-origin"
            src={`/api/themes/${themeId}/preview/${page}?v=${view.head}`} />
        </main>
        <aside className="right">
          {sel?.kind === "design" && <DesignPanel design={t.design} onChange={(patch) => send([{ op: "updateDesign", patch }])} />}
          {selected && <SettingsPanel key={selected.id + view.head} section={selected} meta={meta.find((m) => m.type === selected.type)} onChange={(settings) => send([{ op: "updateSection", id: selected.id, settings }])} />}
          {!sel && <p className="muted pad">Click a section in the preview or the list to edit it.</p>}
        </aside>
      </div>
      {deploy.open && (
        <div className="modal" onClick={() => !deploy.running && setDeploy((d) => ({ ...d, open: false }))}>
          <div className="card narrow" onClick={(e) => e.stopPropagation()}>
            <h2>Deploy to Ghost</h2>
            <label>Site<select value={deploy.siteId} onChange={(e) => setDeploy((d) => ({ ...d, siteId: e.target.value }))}><option value="">—</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.ghostUrl})</option>)}</select></label>
            <label className="check"><input type="checkbox" checked={deploy.activate} onChange={(e) => setDeploy((d) => ({ ...d, activate: e.target.checked }))} /> Activate after upload (replaces the live theme)</label>
            <ol className="steps">{deploy.steps.map((s) => <li key={s.name} className={s.status}>{s.status === "done" ? "✓" : s.status === "failed" ? "✗" : "•"} {s.name}{s.ms !== undefined ? ` (${s.ms} ms)` : ""}{s.note ? ` — ${s.note}` : ""}</li>)}</ol>
            {deploy.error && <p className="error">{deploy.error}</p>}
            {!deploy.error && deploy.steps.length > 0 && !deploy.running && <p className="okmsg">Deployed.</p>}
            <div className="row"><button className="primary" disabled={deploy.running || !deploy.siteId} onClick={runDeploy}>{deploy.running ? "Deploying…" : "Deploy"}</button>
              <button disabled={deploy.running} onClick={() => setDeploy((d) => ({ ...d, open: false }))}>Close</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function SectionRow({ s, meta, active, onClick, children }: { s: Section; meta: SectionMeta[]; active: boolean; onClick: () => void; children?: React.ReactNode }) {
  return <li className={active ? "active" : ""} onClick={onClick}><span>{meta.find((m) => m.type === s.type)?.label ?? s.type}</span><span className="acts">{children}</span></li>;
}

function SettingsPanel({ section, meta, onChange }: { section: Section; meta?: SectionMeta; onChange: (s: Record<string, unknown>) => Promise<boolean> | void }) {
  const [err, setErr] = useState("");
  if (!meta) return null;
  const commit = async (key: string, value: unknown) => { setErr(""); const ok = await onChange({ [key]: value }); if (ok === false) setErr(`Could not save “${key}”`); };
  const groups: Record<string, FieldInfo[]> = { Content: [], Style: [], Layout: [], Advanced: [] };
  const styleKeys = new Set(["background", "align", "columns", "layout"]); const layoutKeys = new Set(["width", "height", "paddingTop", "paddingBottom", "phoneColumns", "titleLevel", "eyebrowLevel"]);
  for (const f of meta.fields) (f.key === "anchor" ? groups.Advanced : layoutKeys.has(f.key) ? groups.Layout : styleKeys.has(f.key) ? groups.Style : groups.Content).push(f);
  return (
    <div className="panel">
      <h2>{meta.label}</h2>
      {err && <p className="error">{err}</p>}
      {Object.entries(groups).filter(([, f]) => f.length).map(([g, fields]) => (
        <details key={g} open={g === "Content"}><summary>{g}</summary>
          {fields.map((f) => <Field key={f.key} f={f} value={section.settings[f.key]} onCommit={(v) => commit(f.key, v)} />)}
        </details>))}
    </div>
  );
}

function Field({ f, value, onCommit }: { f: FieldInfo; value: any; onCommit: (v: unknown) => void }) {
  const label = f.key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
  const [draft, setDraft] = useState<string>(f.kind === "json" ? JSON.stringify(value ?? f.value, null, 1) : String(value ?? ""));
  const [bad, setBad] = useState("");
  if (f.kind === "boolean") return <label className="check"><input type="checkbox" checked={!!value} onChange={(e) => onCommit(e.target.checked)} /> {label}</label>;
  if (f.kind === "enum") return <label>{label}<select value={String(value)} onChange={(e) => onCommit(typeof f.options?.[0] === "number" ? Number(e.target.value) : e.target.value)}>{f.options?.map((o) => <option key={String(o)} value={String(o)}>{String(o)}</option>)}</select></label>;
  if (f.kind === "number") return <label>{label}<input type="number" min={f.min} max={f.max} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => onCommit(draft === "" ? undefined : Number(draft))} /></label>;
  if (f.kind === "json") return <label>{label} <span className="muted small">(JSON)</span><textarea rows={8} value={draft} onChange={(e) => { setDraft(e.target.value); setBad(""); }}
    onBlur={() => { try { onCommit(JSON.parse(draft)); setBad(""); } catch { setBad("Invalid JSON"); } }} />{bad && <span className="error">{bad}</span>}</label>;
  if (f.key === "image") return <label>{label}<input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => onCommit(draft)} placeholder="https://… or upload" />
    <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; try { const r = await api.upload(file); setDraft(r.ref); onCommit(r.ref); } catch (x) { setBad((x as Error).message); } }} />{bad && <span className="error">{bad}</span>}</label>;
  const long = String(value ?? "").length > 50;
  return <label>{label}{long ? <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => onCommit(draft)} /> : <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => onCommit(draft)} />}</label>;
}

function DesignPanel({ design, onChange }: { design: Record<string, any>; onChange: (p: Record<string, unknown>) => void }) {
  const color = (k: string, label: string) => <label className="color">{label}<input type="color" value={design[k]} onChange={(e) => onChange({ [k]: e.target.value })} /></label>;
  const sel = (k: string, opts: string[]) => <select value={design[k]} onChange={(e) => onChange({ [k]: e.target.value })}>{opts.map((o) => <option key={o}>{o}</option>)}</select>;
  const btn = (patch: Record<string, unknown>) => onChange({ button: { ...design.button, ...patch } });
  const [css, setCss] = useState<string>(design.customCss);
  return (
    <div className="panel">
      <h2>Design system</h2>
      <details open><summary>Colors</summary>{color("brand", "Brand")}{color("bg", "Background")}{color("text", "Text")}{color("muted", "Muted")}{color("surface", "Surface")}</details>
      <details open><summary>Shape & spacing</summary>
        <label>Corner radius ({design.radius}px)<input type="range" min={0} max={32} value={design.radius} onChange={(e) => onChange({ radius: Number(e.target.value) })} /></label>
        <label>Spacing {sel("spacing", ["compact", "normal", "relaxed"])}</label><label>Shadow {sel("shadow", ["none", "soft", "strong"])}</label></details>
      <details><summary>Fonts</summary>
        <label>Heading<input defaultValue={design.fontHeading} onBlur={(e) => onChange({ fontHeading: e.target.value })} /></label>
        <label>Body<input defaultValue={design.fontBody} onBlur={(e) => onChange({ fontBody: e.target.value })} /></label></details>
      <details><summary>Buttons</summary>
        <label>Size<select value={design.button.size} onChange={(e) => btn({ size: e.target.value })}>{["sm", "md", "lg"].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label>Hover<select value={design.button.hover} onChange={(e) => btn({ hover: e.target.value })}>{["none", "lift", "zoom"].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={design.button.uppercase} onChange={(e) => btn({ uppercase: e.target.checked })} /> Uppercase</label></details>
      <details><summary>Dark mode & direction</summary>
        <label>Dark mode {sel("darkMode", ["off", "auto", "toggle"])}</label>
        <label className="check"><input type="checkbox" checked={design.rtl} onChange={(e) => onChange({ rtl: e.target.checked })} /> Right-to-left</label></details>
      <details><summary>Custom CSS</summary><textarea rows={8} value={css} onChange={(e) => setCss(e.target.value)} onBlur={() => onChange({ customCss: css })} /></details>
    </div>
  );
}
