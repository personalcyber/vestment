import { type FieldInfo, type Section, type SectionMeta, api } from "../api.ts";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { saveItemClip, loadItemClip, sameKeys, IMAGE_KEYS } from "./clipboard.ts";
import { fieldLabel, fieldHint } from "../fieldLabels.ts";
import { ImageInput } from "../Images.tsx";
import { PickerInput, MonthPicker } from "../Pickers.tsx";
import { optGlyph, SIZE_TXT, TAB_ICON } from "./glyphs.tsx";
import { Tabs, Button, Banner, useLayer } from "../ui/index.ts";
import { uploadedStack, ghostFonts, SYSTEM_FONTS } from "../fonts.ts";

export function ArrayEditor({ f, value, label, onCommit, siteId }: { f: FieldInfo; value: unknown; label: string; onCommit: (v: unknown[]) => void; siteId?: string | null }) {
  const [items, setItems] = useState<Record<string, any>[]>(Array.isArray(value) ? (value as any) : []);
  const [, bump] = useState(0);
  const it = f.item!; const canAdd = it.max === undefined || items.length < it.max; const canRemove = items.length > (it.min ?? 0);
  const structural = (n: Record<string, any>[]) => { setItems(n); onCommit(n); };
  const edit = (i: number, key: string, v: unknown) => setItems((cur) => cur.map((x, k) => (k === i ? { ...x, [key]: v } : x)));
  const heading = (x: Record<string, any>, i: number) => String(Object.values(x).find((v) => typeof v === "string" && v.trim()) ?? `Item ${i + 1}`).slice(0, 32);
  return (
    <div className="arr"><span className="muted small">{label} ({items.length})</span>
      {items.map((x, i) => (
        <details key={i} className="arr-item"><summary>{heading(x, i)}
          <span className="acts2" onClick={(e) => e.preventDefault()}>
            <Button disabled={i === 0} title="Move up" onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; structural(n); }}>↑</Button>
            <Button disabled={i === items.length - 1} title="Move down" onClick={() => { const n = [...items]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; structural(n); }}>↓</Button>
            <Button title="Copy this item (paste it into another list, section or theme)" onClick={() => { saveItemClip({ keys: Object.keys(it.blank), item: Object.fromEntries(Object.keys(it.blank).map((k) => [k, x[k]])) }); bump((n) => n + 1); }}>⎘</Button>
            <Button disabled={!canAdd} title="Duplicate" onClick={() => { const n = [...items]; n.splice(i + 1, 0, structuredClone(x)); structural(n); }}>⧉</Button>
            <Button disabled={!canRemove} title="Remove" onClick={() => structural(items.filter((_, k) => k !== i))}>✕</Button></span></summary>
          {it.fields.map((sf) => <ItemField key={sf.key} f={sf} value={x[sf.key]} siteId={siteId} item={x} hasAlt={it.fields.some((q) => q.key === "alt")} onChange={(v) => edit(i, sf.key, v)} onBlur={() => onCommit(items)} onNow={(v) => structural(items.map((y, k) => (k === i ? { ...y, [sf.key]: v } : y)))} onNowMany={(patch) => structural(items.map((y, k) => (k === i ? { ...y, ...patch } : y)))} />)}
        </details>))}
      <Button disabled={!canAdd} onClick={() => structural([...items, structuredClone(it.blank)])}>+ Add item</Button>
      {(() => { const ic = loadItemClip(); return ic && sameKeys(ic.keys, Object.keys(it.blank)) ? <Button disabled={!canAdd} title="Paste the copied item at the end of this list" onClick={() => structural([...items, structuredClone({ ...it.blank, ...ic.item })])}>Paste item</Button> : null; })()}
    </div>);
}

function ItemField({ f, value, onChange, onBlur, onNow, onNowMany, siteId, item, hasAlt }: { f: FieldInfo; value: any; onChange: (v: unknown) => void; onBlur: () => void; onNow: (v: unknown) => void; onNowMany?: (patch: Record<string, unknown>) => void; siteId?: string | null; item?: Record<string, any>; hasAlt?: boolean }) {
  const label = fieldLabel(f.key);
  if (IMAGE_KEYS.has(f.key) && f.kind === "string") return <ImageInput label={label} value={String(value ?? "")} siteId={siteId ?? null} onChange={(v, alt) => { const patch: Record<string, unknown> = { [f.key]: v }; if (alt && hasAlt && !String(item?.alt ?? "").trim()) patch.alt = alt; if (onNowMany) onNowMany(patch); else onNow(v); }} />;
  if (f.format) return <PickerInput label={label} format={f.format} value={String(value ?? "")} allowEmpty={f.allowEmpty} onCommit={(v) => onNow(v)} />;
  if (f.kind === "boolean") return <label className="check"><input type="checkbox" checked={!!value} onChange={(e) => onNow(e.target.checked)} /> {label}</label>;
  if (f.kind === "enum" && f.key.endsWith("Icon")) return <IconPicker label={label} value={String(value ?? "")} onPick={(v) => onNow(v)} />;
  if (f.kind === "enum" && segmented(f)) return <Seg label={label} value={value} f={f} onPick={(v) => onNow(v)} />;
  if (f.kind === "enum") return <label>{label}<select value={String(value)} onChange={(e) => onNow(typeof f.options?.[0] === "number" ? Number(e.target.value) : e.target.value)}>{f.options?.map((o) => <option key={String(o)}>{String(o)}</option>)}</select></label>;
  if (f.kind === "number") return <label>{label}<input type="number" value={value ?? 0} min={f.min} max={f.max} onChange={(e) => onChange(Number(e.target.value))} onBlur={onBlur} /></label>;
  if (f.kind === "lines") return <label>{label} <span className="muted small">(one per line)</span><textarea rows={3} value={(value ?? []).join("\n")} onChange={(e) => onChange(e.target.value.split("\n"))} onBlur={() => { onChange((value ?? []).filter((x: string) => x.trim())); onBlur(); }} /></label>;
  const long = String(value ?? "").length > 50;
  return <label>{label}{long ? <textarea rows={3} value={value ?? ""} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} /> : <input value={value ?? ""} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />}</label>;
}
/** Should this enum be a row of buttons (icons or short words) instead of a drop-down? */
function segmented(f: FieldInfo): boolean {
  const opts = f.options ?? []; if (opts.length < 2 || opts.length > 5) return false;
  if (opts.every((o) => optGlyph(f.key, o) !== undefined)) return true;
  if (opts.every((o) => String(o) in SIZE_TXT)) return true;
  return opts.length <= 4 && opts.every((o) => String(o).length <= 8) && !/Icon$/.test(f.key);
}
export function Seg({ label, value, f, onPick }: { label: string; value: unknown; f: FieldInfo; onPick: (v: string | number) => void }) {
  return (
    <div className="seg-f"><span className="seg-l" id={`seg-${f.key}`}>{label}</span>
      <div className="seg" role="radiogroup" aria-labelledby={`seg-${f.key}`}>
        {f.options!.map((o) => { const g = optGlyph(f.key, o); const on = String(o) === String(value);
          return <button key={String(o)} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} title={String(o)} aria-label={`${label}: ${o}`} onClick={() => onPick(o)}>{g ?? <span className="seg-t">{f.options!.every((x) => String(x) in SIZE_TXT) ? SIZE_TXT[String(o)] : String(o)}</span>}</button>; })}
      </div>
    </div>);
}
/** Fields that need the full width of the panel; the rest sit two to a row. */
const wideField = (f: FieldInfo, value: unknown): boolean => {
  if (f.kind === "json" || f.kind === "lines" || f.item || IMAGE_KEYS.has(f.key)) return true;
  if (f.kind === "string") return /^(title|subtitle|text|description|body|caption|lead|message|name|bio|quote|summary|label)$/i.test(f.key) || String(value ?? "").length > 26 || /(Text|Title|Description|Caption)$/.test(f.key);
  if (f.kind === "enum") { if (/Icon$/.test(f.key)) return false; if (segmented(f)) return (f.options?.length ?? 0) > 3 && !(f.options ?? []).every((o) => optGlyph(f.key, o) !== undefined || String(o) in SIZE_TXT) && (f.options ?? []).some((o) => String(o).length > 5); return (f.options ?? []).some((o) => String(o).length > 14); }
  return false;
};

/** Ghost mode of the Donations section only works when the connected site has Stripe and Tips and donations on. Warn when the site says so, give the plain note when it can't say. */
function DonationsGhostNote({ siteId }: { siteId: string | null }) {
  const [st, setSt] = useState<{ stripe: boolean | null; donations: boolean | null } | null>(null);
  useEffect(() => { setSt(null); if (!siteId) return; let live = true; api.get<{ stripe: boolean | null; donations: boolean | null }>(`/api/sites/${siteId}/donations-status`).then((r) => { if (live) setSt(r); }).catch(() => { /* unknown: the plain note stays */ }); return () => { live = false; }; }, [siteId]);
  const off = [st?.stripe === false && "Stripe is not connected", st?.donations === false && "Tips and donations is turned off"].filter(Boolean);
  if (off.length) return <Banner tone="warn" role="alert" data-testid="don-ghost-warn">On the connected site {off.join(" and ")}, so the Donate button will open nothing. Fix it in Ghost Admin under Settings, Growth.</Banner>;
  return <Banner tone="info" role="status" data-testid="don-ghost-note">{st?.stripe && st.donations !== false ? "The connected site has Stripe connected. " : ""}Ghost mode needs Stripe connected and Tips and donations turned on in Ghost Admin (Settings, Growth).{siteId ? "" : " Connect a site to check this here."}</Banner>;
}

export function SettingsPanel({ section, meta, onChange, onSave, onCopyStyle, onPasteStyle, crumb, siteId }: { siteId: string | null; section: Section; meta?: SectionMeta; crumb: string; onSave?: () => void; onCopyStyle?: () => void; onPasteStyle?: () => void; onChange: (s: Record<string, unknown>) => Promise<boolean> | void }) {
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<string>(() => { try { return localStorage.getItem("gb-panel-tab") ?? "Content"; } catch { return "Content"; } });
  const pickTab = (g: string) => { setTab(g); try { localStorage.setItem("gb-panel-tab", g); } catch { /* storage unavailable */ } };
  if (!meta) return null;
  const commit = async (key: string, value: unknown) => { setErr(""); const ok = await onChange({ [key]: value }); if (ok === false) setErr(`Could not save “${key}”`); };
  const groups: Record<string, FieldInfo[]> = { Content: [], Style: [], Layout: [], Motion: [], Advanced: [] };
  const styleKeys = new Set(["dateStyle", "cardStyle", "leadSize", "thumbShape", "dividers", "rule", "bg", "bgColor", "border", "shape", "overlay", "lightText", "menuAlign", "menuStyle", "menuSize", "menuUppercase", "subscribeStyle", "background", "bgFrom", "bgTo", "bgAngle", "bgImage", "bgVideo", "bgPoster", "bgOverlay", "bgPosition", "align", "columns", "layout"]);
  // The background controls that matter for the chosen background; the rest stay out of the way.
  const bg = String((section.type === "footer" ? section.settings.bg : section.settings.background) ?? "none");
  const colShown = (k: string) => { const m = /^(left|right)(Eyebrow|Title|Text|Items|Cite|ButtonLabel|ButtonUrl|Image|ImageAlt|Boxed)$/.exec(k); if (!m || section.type !== "two-columns") return true; const kind = String(section.settings[m[1] + "Kind"] ?? ""); const x = m[2]; return kind === "image" ? x === "Image" || x === "ImageAlt" || x === "Boxed" : kind === "quote" ? x === "Text" || x === "Cite" || x === "Boxed" : kind === "list" ? x !== "Image" && x !== "ImageAlt" && x !== "Cite" : x !== "Image" && x !== "ImageAlt" && x !== "Items" && x !== "Cite"; };
  const donShown = (k: string) => {
    if (section.type !== "donation") return true;
    const st = String(section.settings.style ?? "plain"), ghost = section.settings.linkMode === "ghost", rich = st === "card" || st === "bold";
    if (k === "frequency") return !ghost;
    if (/^(amounts|other.*|suggested)$/.test(k)) return !ghost && (k !== "suggested" || rich);
    if (/^donate/.test(k)) return ghost;
    if (k === "image" || k === "imageAlt" || k === "note") return rich;
    if (/^goal/.test(k) || k === "motion") return st === "bold";
    return true;
  };
  const bgShown = (k: string) => !donShown(k) ? false : !colShown(k) ? false : k === "bgColor" ? bg === "color" : k === "bgFrom" || k === "bgTo" || k === "bgAngle" ? bg === "gradient-custom" : k === "bgImage" ? bg === "image" : k === "bgVideo" ? bg === "video" : k === "bgPoster" ? bg === "video" : k === "bgImages" || k === "bgKbDuration" || k === "bgKbFade" || k === "bgKbMotion" ? bg === "kenburns" : k === "bgOverlay" || k === "bgPosition" ? bg === "image" || bg === "video" || bg === "cover" || bg === "kenburns" : true; const layoutKeys = new Set(["align", "layout", "spaceAbove", "sideCount", "sideStyle", "leadShape", "thumbSize", "imageSide", "cardImage", "columns", "imageShape", "coverHeight", "frame", "overlap", "colAlign", "ratio", "gap", "reverseOnPhone", "divider", "width", "contentWidth", "height", "spaceAbove", "spaceBelow", "phoneColumns", "titleLevel", "eyebrowLevel", "minHeight", "valign", "phoneSpaceAbove", "phoneSpaceBelow", "phoneText", "listWidth", "groupBy"]);
  const HEADER_TAB: Record<string, string> = { logoHeight: "Style", bg: "Style", border: "Style", shape: "Style", lightText: "Style", menuStyle: "Style", menuSize: "Style", menuUppercase: "Style", submenuStyle: "Style", submenuIndicator: "Style", submenuMotion: "Style", submenuWidth: "Style", layout: "Layout", height: "Layout", width: "Layout", frame: "Layout", menuAlign: "Layout", sticky: "Layout", overlay: "Layout" };
  for (const f of meta.fields.filter((x) => bgShown(x.key))) if (section.type === "header") groups[HEADER_TAB[f.key] ?? "Content"].push(f); else (f.key === "anchor" || f.key === "hideOn" ? groups.Advanced : f.key === "reveal" ? groups.Motion : layoutKeys.has(f.key) ? groups.Layout : styleKeys.has(f.key) ? groups.Style : groups.Content).push(f);
  return (
    <div className="panel">
      <h2>{meta.label}</h2><span className="crumb muted small">{crumb}</span>
      <div className="row wrap">
        {onSave && <Button onClick={onSave}>★ Save to Wardrobe</Button>}
        {onCopyStyle && <Button onClick={onCopyStyle} title="Copy width, background, spacing, motion, visibility">Copy style</Button>}
        {onPasteStyle && <Button onClick={onPasteStyle}>Paste style</Button>}
      </div>
      {err && <p className="error">{err}</p>}
      {section.type === "donation" && section.settings.linkMode === "ghost" && <DonationsGhostNote siteId={siteId} />}
      {(() => { const have = Object.entries(groups).filter(([, f]) => f.length); const cur = have.find(([g]) => g === tab) ?? have[0]; if (!cur) return null; return <>
        {have.length > 1 && <Tabs variant="pills" label="Setting groups" value={cur[0]} onChange={pickTab} items={have.map(([g, f]) => ({ id: g, label: g, title: `${g} (${f.length})`, icon: TAB_ICON[g] }))} />}
        <div className="fgrid" role="tabpanel" aria-label={cur[0]}>{cur[1].map((f) => { const hint = f.kind === "json" || f.item ? undefined : fieldHint(f.key, f.description); return <div key={f.key} className={hint || wideField(f, section.settings[f.key]) ? "full" : ""}><Field f={f} value={section.settings[f.key]} siteId={siteId} settings={section.settings} onMany={(patch) => onChange(patch)} onCommit={(v) => commit(f.key, v)} />{hint && <p className="fhint">{hint}</p>}</div>; })}</div></>; })()}
    </div>
  );
}

function Field({ f, value, onCommit, onMany, siteId, settings }: { f: FieldInfo; value: any; onCommit: (v: unknown) => void; onMany?: (patch: Record<string, unknown>) => void; siteId?: string | null; settings?: Record<string, any> }) {
  const label = fieldLabel(f.key);
  const [draft, setDraft] = useState<string>(f.kind === "json" ? JSON.stringify(value ?? f.value, null, 1) : f.kind === "lines" ? (value ?? []).join("\n") : String(value ?? ""));
  const [bad, setBad] = useState("");
  const saved = f.kind === "json" ? JSON.stringify(value ?? f.value, null, 1) : f.kind === "lines" ? (value ?? []).join("\n") : String(value ?? "");
  useEffect(() => { setDraft(saved); }, [saved]); // an outside change (undo, paste style) shows up; typing is not saved until blur, so it is never overwritten mid-edit
  if (f.format) return <PickerInput label={label} format={f.format} value={String(value ?? "")} allowEmpty={f.allowEmpty} onCommit={(v) => onCommit(v)} />;
  if (f.kind === "number" && f.key === "month" && settings && typeof settings.year === "number") return null; // shown together with the year as one month picker
  if (f.kind === "number" && f.key === "year" && settings && typeof settings.month === "number" && onMany) return <MonthPicker label="Start month" year={Number(value)} month={settings.month} onChange={(p) => onMany(p)} />;
  if (f.kind === "boolean") return <label className="check"><input type="checkbox" checked={!!value} onChange={(e) => onCommit(e.target.checked)} /> {label}</label>;
  if (f.kind === "enum" && f.key.endsWith("Icon")) return <IconPicker label={label} value={String(value ?? "")} onPick={(v) => onCommit(v)} />;
  if (f.kind === "enum" && segmented(f)) return <Seg label={label} value={value} f={f} onPick={(v) => onCommit(v)} />;
  if (f.kind === "enum") return <label>{label}<select value={String(value)} onChange={(e) => onCommit(typeof f.options?.[0] === "number" ? Number(e.target.value) : e.target.value)}>{f.options?.map((o) => <option key={String(o)} value={String(o)}>{String(o)}</option>)}</select></label>;
  if (f.kind === "string" && (f.key === "bgFrom" || f.key === "bgTo" || f.key === "bgColor")) return <label className="color">{f.key === "bgFrom" ? "Gradient from" : f.key === "bgTo" ? "Gradient to" : "Background colour"}<input type="color" value={/^#[0-9a-fA-F]{6}$/.test(String(value ?? f.value)) ? String(value ?? f.value) : "#4f46e5"} onChange={(e) => onCommit(e.target.value)} /></label>;
  if (f.kind === "number") return <label>{label}<input type="number" min={f.min} max={f.max} step={/^(space|phoneSpace)/.test(f.key) ? 0.25 : undefined} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => onCommit(draft === "" ? undefined : Number(draft))} /></label>;
  if (f.item) return <ArrayEditor f={f} value={value} label={label} siteId={siteId} onCommit={(v) => onCommit(v)} />;
  if (f.kind === "lines") return <label>{label} <span className="muted small">(one per line)</span><textarea rows={4} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => onCommit(draft.split("\n").filter((x) => x.trim()))} /></label>;
  if (f.kind === "json") return <label>{label} <span className="muted small">(JSON)</span><textarea rows={8} value={draft} onChange={(e) => { setDraft(e.target.value); setBad(""); }}
    onBlur={() => { try { onCommit(JSON.parse(draft)); setBad(""); } catch { setBad("Invalid JSON"); } }} />{bad && <span className="error">{bad}</span>}</label>;
  if (IMAGE_KEYS.has(f.key) && f.kind === "string") return <ImageInput label={label} value={String(value ?? "")} siteId={siteId ?? null}
    onChange={(v, alt) => { const patch: Record<string, unknown> = { [f.key]: v }; if (alt && f.key === "image" && settings && "imageAlt" in settings && !String(settings.imageAlt ?? "").trim()) patch.imageAlt = alt; if (onMany) onMany(patch); else onCommit(v); }} />;
  const long = String(value ?? "").length > 50;
  return <label>{label}{long ? <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => onCommit(draft)} /> : <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => onCommit(draft)} />}</label>;
}

/** A drop-down of system fonts, Ghost's own fonts and any uploaded ones, with "Custom…" for a hand-written font list. */
export function FontSelect({ label, role, value, uploads, onPick }: { label: string; role: "heading" | "body"; value: string; uploads: { family: string }[]; onPick: (v: string) => void }) {
  const ups = [...new Set(uploads.map((u) => u.family))].map((f) => ({ label: f, value: uploadedStack(f) }));
  const ghost = ghostFonts(role);
  const known = [...SYSTEM_FONTS, ...ghost, ...ups].some((o) => o.value === value);
  const [custom, setCustom] = useState(!known);
  const sel = custom || !known ? "__custom" : value;
  return <div className="fontsel">
    <label>{label}<select value={sel} onChange={(e) => { if (e.target.value === "__custom") setCustom(true); else { setCustom(false); onPick(e.target.value); } }}>
      <optgroup label="System fonts">{SYSTEM_FONTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
      <optgroup label="Ghost fonts (set on Ghost when you deploy)">{ghost.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
      {ups.length > 0 && <optgroup label="Uploaded fonts">{ups.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
      <option value="__custom">Custom…</option>
    </select></label>
    {sel === "__custom" && <label className="small">Font list<input defaultValue={value} placeholder='"My Font", Georgia, serif' onBlur={(e) => { if (e.target.value.trim()) onPick(e.target.value.trim()); }} /></label>}
    <p className="small muted fontprev" style={{ fontFamily: value }} /* ui-dynamic: the chosen font */>The quick brown fox jumps over the lazy dog</p>
  </div>;
}

export function FontUploads({ design, onChange }: { design: Record<string, any>; onChange: (p: Record<string, unknown>) => void }) {
  const fonts: { family: string; file: string; weight: number; style: string }[] = design.fonts ?? [];
  const [err, setErr] = useState("");
  const add = async (f: File | undefined) => {
    if (!f) return; setErr("");
    try {
      const r = await api.postFile<{ ref: string }>("/api/fonts", f);
      const family = f.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9 _-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "Custom font";
      onChange({ fonts: [...fonts, { family, file: r.ref, weight: 400, style: "normal" }] });
    } catch (e: any) { setErr(e.message); }
  };
  const stack = (fam: string) => `"${fam}", system-ui, sans-serif`;
  const set = (i: number, p: object) => onChange({ fonts: fonts.map((f, j) => (j === i ? { ...f, ...p } : f)) });
  return <div className="fontups">
    {fonts.map((f, i) => <div key={f.file + i} className="fontup">
      <input aria-label="Font family name" defaultValue={f.family} onBlur={(e) => e.target.value.trim() && set(i, { family: e.target.value.trim() })} />
      <select aria-label="Weight" value={f.weight} onChange={(e) => set(i, { weight: Number(e.target.value) })}>{[300, 400, 500, 600, 700, 800].map((w) => <option key={w}>{w}</option>)}</select>
      <select aria-label="Style" value={f.style} onChange={(e) => set(i, { style: e.target.value })}><option>normal</option><option>italic</option></select>
      <Button variant="link" onClick={() => onChange({ fontHeading: stack(f.family) })}>Use for headings</Button>
      <Button variant="link" onClick={() => onChange({ fontBody: stack(f.family) })}>Use for body</Button>
      <Button variant="link" aria-label={`Remove ${f.family}`} onClick={() => onChange({ fonts: fonts.filter((_, j) => j !== i) })}>Remove</Button>
    </div>)}
    {fonts.length < 8 && <label className="filebtn">Upload font (woff2, woff, ttf, otf)<input type="file" accept=".woff2,.woff,.ttf,.otf" hidden onChange={(e) => { add(e.target.files?.[0]); e.target.value = ""; }} /></label>}
    {err && <p className="err" role="alert">{err}</p>}
  </div>;
}
export function AltText({ themeId, onRefresh }: { themeId: string; onRefresh: () => Promise<void> }) {
  const [c, setC] = useState<{ missing: number; describable: number } | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const load = () => api.get<{ missing: number; describable: number }>(`/api/themes/${themeId}/alt-text`).then(setC).catch(() => setC(null));
  useEffect(() => { void load(); }, [themeId]);
  const write = async () => { setBusy(true); setMsg(""); try { const r = await api.post<{ written: number; failed: number; remaining: number }>(`/api/themes/${themeId}/alt-text`); await onRefresh(); await load(); setMsg(r.written ? `Wrote ${r.written} description${r.written === 1 ? "" : "s"}. Undo (Ctrl/⌘ Z) reverts them all.` : "Nothing was written."); } catch (e) { setMsg((e as Error).message); } setBusy(false); };
  if (!c) return null;
  return <div className="alttext"><p className="small"><b>{c.missing}</b> image{c.missing === 1 ? "" : "s"} without a description{c.missing > c.describable ? ` (${c.describable} can be written; images from other websites can't)` : ""}.</p>
    {c.describable > 0 && <Button disabled={busy} onClick={write}>{busy ? "Writing…" : `Write ${c.describable} with AI`}</Button>}{msg && <p className="small" role="status">{msg}</p>}</div>;
}
/** The Google Calendar every events list can share (Design → Events calendar). */
export function CalendarSetting({ value, onChange }: { value: { google: string; limit: number; holidays?: boolean }; onChange: (c: { google: string; limit: number; holidays?: boolean }) => void }) {
  const [g, setG] = useState(value.google); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState(false);
  const save = () => { if (g.trim() !== value.google) onChange({ ...value, google: g.trim() }); };
  const check = async () => {
    setBusy(true); setMsg(null);
    try { const r = await api.post<{ ok: boolean; upcoming?: number; next?: { date: string; title: string }[]; error?: string }>("/api/calendar/check", { source: g.trim() }); setMsg(r.ok ? { ok: true, text: `Found ${r.upcoming} event${r.upcoming === 1 ? "" : "s"} in the next year${r.next?.length ? `, starting with “${r.next[0].title}” on ${r.next[0].date}` : ""}.` } : { ok: false, text: r.error ?? "Could not read that calendar" }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  return (
    <div>
      <label>Google Calendar<input value={g} placeholder="name@gmail.com or the public iCal link" onChange={(e) => setG(e.target.value)} onBlur={save} /></label>
      <label>Most events to take from it<input type="number" min={1} max={100} value={value.limit} onChange={(e) => onChange({ ...value, limit: Math.max(1, Math.min(100, Number(e.target.value) || 10)) })} /></label>
      <label className="check"><input type="checkbox" checked={value.holidays === true} onChange={(e) => onChange({ ...value, holidays: e.target.checked })} /> Tint US holidays in month calendars</label>
      <p className="hint">Uses Google's public US holidays calendar (federal holidays and observances), added each time the theme is built or deployed. A month calendar can follow this or switch holidays on or off itself.</p>
      <div className="row"><Button disabled={busy || !g.trim()} onClick={async () => { save(); await check(); }}>{busy ? "Checking…" : "Check calendar"}</Button></div>
      {msg && <p className={msg.ok ? "hint" : "error"} role="status">{msg.text}</p>}
      <p className="hint">Every section that lists events (Event list, Month calendar and the posts + sidebar events lists) adds this calendar's events to the ones you type in, each time the theme is built or deployed. A section can switch it off, or use a different calendar of its own. The calendar must be public: in Google Calendar, <i>Settings → Integrate calendar</i> has its ID and its “Public address in iCal format”.</p>
    </div>
  );
}

// ---- button icon picker (FR-DS-02 / FR-DS-11) ----
type IconSet = { groups: Record<string, string[]>; icons: Record<string, string> };
let iconSet: Promise<IconSet> | null = null;
const loadIcons = () => (iconSet ??= api.get<IconSet>("/api/icons").catch((e) => { iconSet = null; throw e; }));
const Svg = ({ set, name }: { set: IconSet; name: string }) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: set.icons[name] ?? "" }} />;
/** The icon list that drops down under the button: Escape closes it and focus goes back to the button. */
function IconPop({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(() => ref.current, onClose, { trap: false, closeOnTab: false });
  return <div ref={ref} className="iconpick-pop" role="dialog" aria-label="Choose an icon">{children}</div>;
}
function IconPicker({ label, value, onPick }: { label: string; value: string; onPick: (v: string) => void }) {
  const [set, setSet] = useState<IconSet | null>(null); const [open, setOpen] = useState(false); const [q, setQ] = useState("");
  useEffect(() => { loadIcons().then(setSet).catch(() => setSet(null)); }, []);
  const names = (g: string[]) => g.filter((n) => !q.trim() || n.includes(q.trim().toLowerCase()));
  return <div className="iconpick"><span className="lbl">{label}</span>
    <button type="button" className="iconpick-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>{value && set ? <Svg set={set} name={value} /> : null}<span>{value || "None"}</span></button>
    {open && set && <IconPop onClose={() => setOpen(false)}>
      <input type="search" placeholder="Search icons" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search icons" autoFocus />
      <Button variant="link" type="button" onClick={() => { onPick(""); setOpen(false); }}>No icon</Button>
      {Object.entries(set.groups).map(([g, list]) => names(list).length > 0 && <div key={g}><h5 className="muted small">{g}</h5><div className="iconpick-grid">{names(list).map((n) => <button /* ui-raw: icon grid cell */ type="button" key={n} title={n} aria-label={n} aria-pressed={n === value} className={n === value ? "on" : ""} onClick={() => { onPick(n); setOpen(false); }}><Svg set={set} name={n} /></button>)}</div></div>)}
    </IconPop>}
  </div>;
}
