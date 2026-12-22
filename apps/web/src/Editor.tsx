import { ThemePicker } from "./Logo.tsx";
import { Modal, confirmDialog, promptDialog, Toast, useToast, Tabs, Banner, EmptyState, Loading, Button, MenuList } from "./ui/index.ts";
import { Fragment, useEffect, useRef, useState } from "react";
import { fieldHint, fieldLabel } from "./fieldLabels.ts";
import { MonthPicker, PickerInput } from "./Pickers.tsx";
import { SYSTEM_FONTS, ghostFonts, uploadedStack } from "./fonts.ts";
import { api, ApiError, PAGES, type FieldInfo, type Section, type SectionMeta, type Step, type ThemeView } from "./api.ts";
import type { Focus } from "./App.tsx";
import { ImageInput, ImagesPanel } from "./Images.tsx";
import { AutoDeploy } from "./AutoDeploy.tsx";
import { useViewPrefs } from "./editor/useViewPrefs.ts";
import { DESKTOP_VIEWPORT_H, scaledFrameHeight } from "./editor/viewPrefs.ts";
import { useThemeSession } from "./editor/useThemeSession.ts";
import { useDialogs } from "./editor/useDialogs.ts";
import { SectionPicker } from "./Picker.tsx";
import { contrastWarnings } from "../../../packages/core/src/contrast.ts";
import { runPageChecks, type PageFinding } from "../../../packages/core/src/pagecheck.ts";
import { RibbonGroup, useRibbonFit } from "./editor/Ribbon.tsx";
import { T, LI, PAGE_ICON, CAT_ICON } from "./editor/glyphs.tsx";
import { DesignPanel } from "./editor/DesignPanel.tsx";
import { SettingsPanel } from "./editor/SettingsPanel.tsx";
import { StringsModal, FormsPanel, GhostSettingsModal, SiteModal } from "./editor/modals.tsx";
import { useThumbRefresh } from "./editor/useThumbRefresh.ts";
import { PhoneCheckPanel } from "./editor/PhoneCheck.tsx";
import { AssistantPanel } from "./editor/AssistantPanel.tsx";
import { SecClip, loadClip, saveClip } from "./editor/clipboard.ts";


const PAGE_INFO: Record<string, { label: string; addr: string }> = {
  home: { label: "Home", addr: "/" }, posts: { label: "Blog", addr: "/blog/" }, post: { label: "Post", addr: "/{slug}/" }, page: { label: "Page", addr: "/{slug}/" },
  tag: { label: "Tag", addr: "/tag/{slug}/" }, author: { label: "Author", addr: "/author/{slug}/" }, error: { label: "404", addr: "Not found page" },
};
const STYLE_KEYS = ["width", "background", "bgFrom", "bgTo", "bgAngle", "bgImage", "bgImages", "bgKbDuration", "bgKbFade", "bgKbMotion", "bgVideo", "bgPoster", "bgOverlay", "bgPosition", "spaceAbove", "spaceBelow", "reveal", "hideOn"];
/** Library groups in roughly the order a page is built top to bottom; anything not listed goes last. Sections are alphabetical within a group. */
const LIBRARY_ORDER = ["Hero", "Features", "Content", "Media", "Blog", "Post", "Portfolio", "Events", "Community", "Pricing", "Commerce", "Conversion", "Info", "Docs", "Error"];
function libraryGroups(items: SectionMeta[]): [string, SectionMeta[]][] {
  const rank = (c: string) => { const i = LIBRARY_ORDER.indexOf(c); return i < 0 ? LIBRARY_ORDER.length : i; };
  const by = new Map<string, SectionMeta[]>();
  for (const m of items) by.set(m.category, [...(by.get(m.category) ?? []), m]);
  return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
    .map(([c, ms]) => [c, [...ms].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }))]);
}
type Selection = { kind: "section"; id: string } | { kind: "design" } | null;

export function Editor({ themeId, onBack, focus }: { themeId: string; onBack: () => void; focus?: Focus | null }) {
  const toast = useToast();
  const dlg = useDialogs();
  // The tools that fill the middle of the editor (not dialogs): one at a time, and the editor stays mounted behind them.
  const [tool, setTool] = useState<"images" | "forms" | "phone" | null>(null);
  const toggleTool = (t: "images" | "forms" | "phone") => setTool((c) => (c === t ? null : t));
  const { session, view, meta, sites, mine, report, versions } = useThemeSession(themeId, toast.err);
  const send = session.send; const hist = session.hist;
  const [applyTo, setApplyTo] = useState<{ siteId: string; name: string; busy: boolean } | null>(null);
  const [page, setPage] = useState<string>("home");
  const [sel, setSel] = useState<Selection>({ kind: "design" });
  useEffect(() => { setTool(null); }, [page, sel]); // choosing a page or section in the lists goes back to editing
  const [deploy, setDeploy] = useState<{ open: boolean; running: boolean; steps: Step[]; error?: string; siteId: string; activate: boolean; applyRoutes?: boolean; createPages?: boolean; liveTheme?: string; warn?: boolean; done?: boolean }>({ open: false, running: false, steps: [], siteId: "", activate: true });
  const [dataMode, setDataMode] = useState<"sample" | "site">("sample");
  const styleClip = useRef<Record<string, unknown> | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const clip = useRef<SecClip | null>(loadClip());
  const setClip = (c: SecClip) => { clip.current = c; saveClip(c); };
  const frame = useRef<HTMLIFrameElement>(null);
  // Keep the place in the preview across reloads: which section is selected and where it sits in the viewport (or the raw scroll offset).
  const anchor = useRef<{ page: string; id: string | null; top: number; y: number } | null>(null);
  const selIdRef = useRef<string | null>(null); const pageRef = useRef(page); pageRef.current = page;
  // The settings panel only starts over when a change came from somewhere other than the panel itself (undo, paste style, assistant…); its own edits keep its open groups, items and focus.
  const panelEdit = useRef(false); const lastHead = useRef<number | null>(null); const panelGen = useRef(0);
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});

  useEffect(() => { void (async () => {
    const r = await session.load(); if (!r) return;
    const { view: v, sites: s } = r; setDeploy((d) => ({ ...d, siteId: v.siteId ?? s[0]?.id ?? "" }));
    // Coming from an SEO audit issue: show the page, and select the element that causes it (FR-SEO-05).
    try {
      if (focus && (PAGES as readonly string[]).includes(focus.page)) {
        setPage(focus.page);
        if (focus.find) { const r2 = await api.post<{ id: string | null; note: string }>(`/api/themes/${themeId}/focus`, { page: focus.page, find: focus.find }); if (r2.id) { setSel({ kind: "section", id: r2.id }); toast.ok(r2.note); } else toast.ok("Couldn't pinpoint it in this theme, so the page is shown instead."); }
      }
    } catch (e) { toast.err(e); }
  })(); }, [session]);

  const loaded = !!view;
  const { device, setDevice, scheme, setScheme, panels, setPanels, uiZoom, setUiZoom, closedGroups, setClosedGroups, paneRef, fit, fitRef, zoomRef, DESKTOP_W } = useViewPrefs(loaded);
  // Keyboard shortcuts (FR-ED-10/11). The same handler is attached to the preview iframe.
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    addEventListener("keydown", h); return () => removeEventListener("keydown", h);
  }, []);

  const applyScheme = (doc?: Document | null) => { if (!doc) return; if (scheme === "auto") doc.documentElement.removeAttribute("data-theme"); else doc.documentElement.setAttribute("data-theme", scheme); };
  useEffect(() => { applyScheme(frame.current?.contentDocument); }, [scheme]);
  useEffect(() => { const c = () => setMenu(null); addEventListener("click", c); addEventListener("blur", c); return () => { removeEventListener("click", c); removeEventListener("blur", c); }; }, []);

  // Click-in-place: click selects a section; double-click on text edits it right on the page (FR-ED-01).
  const captureAnchor = () => {
    const win = frame.current?.contentWindow; const doc = frame.current?.contentDocument; if (!win || !doc) return;
    const id = selIdRef.current; const el = id ? (doc.querySelector(`[data-gb-id="${CSS.escape(id)}"]`) as HTMLElement | null) : null;
    anchor.current = { page: pageRef.current, id: el ? id : null, top: el ? el.getBoundingClientRect().top : 0, y: win.scrollY };
  };
  const onFrameLoad = () => {
    const doc = frame.current?.contentDocument; if (!doc) return;
    const win = frame.current!.contentWindow!; const a = anchor.current;
    if (a && a.page === pageRef.current) { // back to where the editor was: the selected section stays at the same height on screen
      const el = a.id ? (doc.querySelector(`[data-gb-id="${CSS.escape(a.id)}"]`) as HTMLElement | null) : null;
      if (el) win.scrollBy(0, el.getBoundingClientRect().top - a.top); else win.scrollTo(0, a.y);
    }
    let raf = 0; win.addEventListener("scroll", () => { if (!raf) raf = win.requestAnimationFrame(() => { raf = 0; captureAnchor(); }); }, { passive: true });
    doc.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable) return;
      const el = t.closest?.("[data-gb-id]") as HTMLElement | null;
      // Form controls keep working so a form can be tried right in the preview (its submissions are real and listed under Forms).
      if (!t.closest?.("[data-gb-form] :is(input,textarea,select,button,label)")) e.preventDefault();
      if (el?.dataset.gbId) setSel({ kind: "section", id: el.dataset.gbId });
    }, true);
    doc.addEventListener("dblclick", (e) => {
      const el = (e.target as HTMLElement).closest?.("[data-gb-f]") as HTMLElement | null;
      const secId = (el?.closest("[data-gb-id]") as HTMLElement | null)?.dataset.gbId;
      if (!el || !secId) return;
      const field = el.dataset.gbF!; const original = el.textContent ?? ""; let done = false;
      e.preventDefault(); el.contentEditable = "plaintext-only"; el.focus();
      const finish = (commit: boolean) => {
        if (done) return; done = true; el.contentEditable = "false";
        const v = (el.textContent ?? "").trim();
        if (commit && v && v !== original) void send([{ op: "updateSection", id: secId, settings: { [field]: v } }]); else el.textContent = original;
      };
      el.addEventListener("blur", () => finish(true), { once: true });
      el.addEventListener("keydown", (ke) => { if (ke.key === "Enter") { ke.preventDefault(); el.blur(); } if (ke.key === "Escape") { ke.preventDefault(); finish(false); el.blur(); } });
    });
    doc.addEventListener("keydown", (e) => keyRef.current(e));
    doc.addEventListener("click", () => setMenu(null));
    doc.addEventListener("contextmenu", (e) => {
      const el = (e.target as HTMLElement).closest?.("[data-gb-id]") as HTMLElement | null; if (!el?.dataset.gbId) return;
      e.preventDefault(); const r = frame.current!.getBoundingClientRect();
      setSel({ kind: "section", id: el.dataset.gbId }); setMenu({ x: r.left / zoomRef.current + e.clientX * fitRef.current, y: r.top / zoomRef.current + e.clientY * fitRef.current, id: el.dataset.gbId });
    });
    applyScheme(doc);
    const style = doc.createElement("style");
    style.textContent = "[data-gb-id]{outline:2px solid transparent;outline-offset:-2px;cursor:pointer}[data-gb-id]:hover{outline-color:rgba(79,70,229,.5)}[data-gb-f]:hover{outline:1px dashed rgba(79,70,229,.7);outline-offset:3px}[contenteditable]{outline:2px solid #4f46e5!important;outline-offset:3px}";
    doc.head.appendChild(style);
  };

  useThumbRefresh(themeId, view?.updated, view?.thumbFresh, (view?.access ?? "manager") !== "viewer");
  const lastAdd = useRef(0);
  const ribbon = useRibbonFit(["publish", "check", "preview", "add", "panels", "site"]);
  if (!view) return <div className="center"><Loading /></div>;
  const t = view.theme;
  const access = view.access ?? "manager"; const canEdit = access !== "viewer"; const canDeploy = access === "manager"; // the server enforces this too; the controls just do not offer what would be refused
  const customs = Object.entries((t as any).customTemplates ?? {}) as [string, { name: string; brand: string }][]; const isCustom = page.startsWith("custom-"); const tplSlug = isCustom ? page.slice(7) : ""; const tplMeta = isCustom ? (t as any).customTemplates?.[tplSlug] as { name: string; brand: string } | undefined : undefined;
  const list: Section[] = (t.pages as Record<string, Section[]>)[page] ?? [];
  const allSections = [t.header, t.footer, ...Object.values(t.pages).flat()];
  const selected = sel?.kind === "section" ? allSections.find((s) => s.id === sel.id) : undefined;
  selIdRef.current = selected?.id ?? null;
  if (lastHead.current !== view.head) { // a new version is about to reload the preview: remember where the editor is, and whether the panel should start over
    if (lastHead.current !== null) { captureAnchor(); if (!panelEdit.current) panelGen.current++; }
    panelEdit.current = false; lastHead.current = view.head;
  }
  const sharedHere = t.archive === "shared" && (page === "tag" || page === "author");
  const addable = meta.filter((m) => !m.global && (m.pages.includes("*") || m.pages.includes(isCustom ? "page" : page)));
  // Where a library double-click inserts: below the selected section on this page, at the top when the header is selected, otherwise at the end.
  const addAt = (() => {
    const i = selected ? list.findIndex((x) => x.id === selected.id) : -1;
    if (i >= 0) return { index: i + 1, label: `below “${meta.find((m) => m.type === list[i].type)?.label ?? list[i].type}”` };
    if (selected?.id === t.header.id) return { index: 0, label: "at the top of the page" };
    return { index: undefined, label: "at the end of the page" };
  })();

  const pageOf = (id: string) => Object.keys(t.pages).find((p) => (t.pages as Record<string, Section[]>)[p].some((x) => x.id === id));
  // crypto.randomUUID only exists on https or localhost; the editor is often opened over plain http on a LAN address, so use getRandomValues (available everywhere).
  const newId = () => "s_" + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, "0")).join("");
  const insertAt = async (type: string, settings: Record<string, unknown> | undefined, index?: number) => {
    const id = newId(); if (await send([{ op: "addSection", page, type, settings, index, id }])) { setSel({ kind: "section", id }); toast.ok(`Added ${meta.find((m) => m.type === type)?.label ?? type}`); }
  };
  // A library entry is added by a double-click, however the browser reports it (a dblclick event, or a second click with detail >= 2), or by Enter/Space (detail 0). Only one add per gesture.
  const addClick = (e: React.MouseEvent, type: string, settings: Record<string, unknown> | undefined, dbl = false) => {
    if (!dbl && e.detail === 1) return;
    const now = Date.now(); if (now - lastAdd.current < 500) return; lastAdd.current = now;
    void insertAt(type, settings, addAt.index);
  };
  keyRef.current = (e: KeyboardEvent) => {
    const tgt = e.target as HTMLElement;
    if (tool) return; // the preview is hidden behind a tool panel: keys must not change what cannot be seen
    if (tgt?.matches?.("input,textarea,select") || tgt?.isContentEditable) return;
    const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase();
    if (k === "?") { dlg.toggle("help"); return; }
    // Keys inside a dialog or menu belong to it: Undo, Delete and friends must not reach the page behind.
    if (tgt?.closest?.("[role=dialog],[role=alertdialog],[role=menu]")) return;
    if (mod && k === "z") { e.preventDefault(); void hist(e.shiftKey ? "redo" : "undo"); return; }
    if (k === "escape") { dlg.close("help"); setSel(null); return; }
    const cur = selected && pageOf(selected.id) === page ? selected : undefined;
    // Copy keeps its normal meaning while text is selected.
    if (mod && k === "c" && cur && !getSelection()?.toString()) { setClip({ type: cur.type, settings: cur.settings }); toast.ok("Section copied"); e.preventDefault(); }
    else if (mod && k === "v" && clip.current) { e.preventDefault(); const i = cur ? list.findIndex((x) => x.id === cur.id) + 1 : undefined; if (meta.find((m) => m.type === clip.current!.type)?.pages.some((p) => p === "*" || p === page)) void insertAt(clip.current.type, clip.current.settings, i); else toast.err(new Error("That section can't be placed on this page")); }
    else if (mod && k === "d" && cur) { e.preventDefault(); void send([{ op: "duplicateSection", page, id: cur.id }]); }
    else if ((k === "delete" || k === "backspace") && cur) { e.preventDefault(); void send([{ op: "removeSection", page, id: cur.id }]); setSel(null); }
  };
  const setItems = (sec: Section, key: string, items: unknown[]) => send([{ op: "updateSection", id: sec.id, settings: { [key]: items } }]);
  const itemLabel = (it: Record<string, any>, i: number) => String(Object.values(it).find((v) => typeof v === "string" && v.trim()) ?? `Item ${i + 1}`).slice(0, 28);
  const moveSec = (id: string, d: number) => { const pg = pageOf(id); if (!pg) return; const i = t.pages[pg].findIndex((x) => x.id === id); const j = i + d; if (j >= 0 && j < t.pages[pg].length) void send([{ op: "moveSection", page: pg, id, index: j }]); };
  const copyStyle = (sec: Section) => { styleClip.current = Object.fromEntries(STYLE_KEYS.filter((k) => sec.settings[k] !== undefined).map((k) => [k, sec.settings[k]])); toast.ok("Style copied"); };
  const pasteStyle = (sec: Section) => { if (styleClip.current) void send([{ op: "updateSection", id: sec.id, settings: styleClip.current }]); };
  const openVersions = session.openVersions;
  const saveMine = async (sec: Section) => {
    const name = await promptDialog({ message: "Name for this saved section", defaultValue: meta.find((m) => m.type === sec.type)?.label ?? sec.type, confirmLabel: "Save" }); if (!name) return;
    if (await session.saveToWardrobe(name, sec.type, sec.settings)) toast.ok("Saved to Wardrobe");
  };

  const validate = () => session.validate();
  const runDeploy = async (confirmReplace = false) => {
    setDeploy((d) => ({ ...d, running: true, steps: [], error: undefined, liveTheme: undefined, warn: false, done: false }));
    try {
      let v = await api.post<{ id: string; steps: Step[]; status: string; error?: string }>(`/api/themes/${themeId}/deploy`, { siteId: deploy.siteId || undefined, activate: deploy.activate, applyRoutes: !!deploy.applyRoutes, createPages: !!deploy.createPages, confirmReplace, wait: false });
      // The deploy runs in the background: keep editing while we poll its steps.
      while (v.status === "running") {
        setDeploy((d) => ({ ...d, steps: v.steps }));
        await new Promise((r) => setTimeout(r, 500));
        v = await api.get(`/api/deploys/${v.id}`);
      }
      setDeploy((d) => ({ ...d, running: false, steps: v.steps, error: v.status === "failed" ? v.error : undefined, warn: v.status === "done_with_warnings", done: v.status !== "failed" }));
    } catch (e: any) {
      if (e instanceof ApiError && e.status === 409 && e.body.code === "live_theme") setDeploy((d) => ({ ...d, running: false, liveTheme: String(e.body.liveTheme) }));
      else setDeploy((d) => ({ ...d, running: false, error: e.message }));
    }
  };

  return (
    <div className="editor" style={uiZoom !== 100 ? ({ zoom: uiZoom / 100, "--ui-zoom": uiZoom / 100 } as React.CSSProperties) : undefined}>
<header className="bar">
        <div className="bar-title">
        <Button onClick={onBack}>← Themes</Button>
        <b className="name">{t.name}</b>
        <span className="muted small">{view.siteId ? (view.originName ? `Site copy of template “${view.originName}”` : view.originTemplateId ? "Its template was deleted" : "Site theme") : "Template"}</span>
        {canEdit && <Button variant="link" size="sm" title="Rename theme" aria-label="Rename theme" onClick={async () => { const n = await promptDialog({ message: "Rename theme", defaultValue: t.name, confirmLabel: "Rename" }); if (n?.trim() && n.trim() !== t.name) await send([{ op: "rename", name: n.trim().slice(0, 80) }]); }}>Rename</Button>}
        <span className="sp" />
        <Button disabled={!canEdit || !view.canUndo} onClick={() => hist("undo")} title="Undo (Ctrl+Z)">↶</Button>
        <Button disabled={!canEdit || !view.canRedo} onClick={() => hist("redo")} title="Redo (Ctrl+Shift+Z)">↷</Button>
        {view.siteId
          ? <Button variant="primary" disabled={!canDeploy} title={canDeploy ? undefined : "Ask a site manager to deploy"} onClick={() => setDeploy((d) => ({ ...d, open: true }))}>Deploy</Button>
          : <Button variant="primary" disabled={!canEdit || !sites.length} title="Make a copy of this template for a site" onClick={() => setApplyTo({ siteId: sites[0]?.id ?? "", name: t.name, busy: false })}>Apply to site…</Button>}
        </div>
        <div className="ribbon" ref={ribbon.ref} role="toolbar" aria-label="Editor tools">
        <RibbonGroup id="preview" label="Preview" collapsed={ribbon.collapsed.has("preview")}>
          <div className="rb-selects">
            {view.siteId && <label className="rb-sel"><span>Data</span>
            <select value={dataMode} title="Preview data" onChange={async (e) => {
const m = e.target.value as "sample" | "site";
if (m === "site") { try { const r = await api.get<{ posts: number; title: string }>(`/api/sites/${view.siteId}/preview-data`); toast.ok(`Using “${r.title}” — ${r.posts} post(s)`); } catch (x) { toast.err(x); return; } }
setDataMode(m);
}}><option value="sample">Sample data</option><option value="site">Live site data</option></select></label>}
            <label className="rb-sel"><span>Colours</span><select value={scheme} onChange={(e) => setScheme(e.target.value as any)} title="Preview colour scheme"><option value="auto">Auto</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
            <label className="rb-sel"><span>Device</span><select value={device} onChange={(e) => setDevice(e.target.value as any)}><option value="desktop">Desktop</option><option value="phone">Phone</option></select></label>
            <label className="rb-sel"><span>Zoom</span><select aria-label="Editor size" title="Shrink the editor to fit a small screen" value={uiZoom} onChange={(e) => setUiZoom(Number(e.target.value))}>{[100, 90, 80, 70].map((z) => <option key={z} value={z}>Editor {z}%</option>)}</select></label>
          </div>
        </RibbonGroup>
        <RibbonGroup id="panels" label="Panels" collapsed={ribbon.collapsed.has("panels")}>
          <button className="tool vt" aria-pressed={panels.left} title={panels.left ? "Hide the pages and sections panel" : "Show the pages and sections panel"} onClick={() => setPanels({ ...panels, left: !panels.left })}>{T(LI.panelL, "Sections")}</button>
          <button className="tool vt" aria-pressed={panels.right} title={panels.right ? "Hide the settings panel" : "Show the settings panel"} onClick={() => setPanels({ ...panels, right: !panels.right })}>{T(LI.panelR, "Settings")}</button>
        </RibbonGroup>
        {canEdit && <RibbonGroup id="add" label="Add content" collapsed={ribbon.collapsed.has("add")}>
          {canEdit && <button className="tool" title="Assistant" onClick={() => dlg.toggle("assistant")} aria-pressed={dlg.isOpen("assistant")}>{T(LI.spark, "Assistant")}</button>}
          <button className="tool" title="Images" aria-pressed={tool === "images"} onClick={() => toggleTool("images")}>{T(LI.media, "Images")}</button>
          <button className="tool" title="Forms" aria-pressed={tool === "forms"} onClick={() => toggleTool("forms")}>{T(LI.form, "Forms")}</button>
          <button className="tool" title="Words" onClick={() => dlg.open("words")}>{T(LI.words, "Words")}</button>
          <button className="tool" title="Menu & redirects" onClick={() => dlg.open("site")}>{T(LI.menu, "Menu")}</button>
        </RibbonGroup>}
        <RibbonGroup id="site" label="Site" collapsed={ribbon.collapsed.has("site")}>
          {view.siteId && canEdit && <button className="tool" title="Save a copy of this design as a template (no site data)" onClick={async () => { const n = (await promptDialog({ message: "Name for the new template", defaultValue: `${t.name} (template)`, confirmLabel: "Save as template" }))?.trim().slice(0, 80); if (!n) return; try { await api.post(`/api/themes/${themeId}/save-as-template`, { name: n }); toast.ok(`Saved “${n}” in Templates`); } catch (x) { toast.err(x); } }}>{T(LI.clock, "Save as template")}</button>}
          {view.siteId && canDeploy && <button className="tool" title="Ghost settings" onClick={() => dlg.open("settings")}>{T(LI.gear, "Ghost settings")}</button>}
          {canEdit && <button className="tool" title="History" onClick={openVersions}>{T(LI.clock, "History")}</button>}
          <button className="tool" onClick={() => dlg.open("help")} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">{T(LI.help, "Help")}</button>
          <ThemePicker className="tool" text="Appearance" />
        </RibbonGroup>
        <RibbonGroup id="check" label="Check" collapsed={ribbon.collapsed.has("check")}>
          <button className="tool" title="Validate against Ghost's theme checker" onClick={validate}>{T(LI.check, "Validate")}</button>
          <button className="tool" aria-pressed={tool === "phone"} onClick={() => toggleTool("phone")} title="Check every page at phone size">{T(LI.phone, "Phone check")}</button>
        </RibbonGroup>
        <RibbonGroup id="publish" label="Publish" collapsed={ribbon.collapsed.has("publish")}>
          <a className="btn tool" title="Download ZIP" href={`/api/themes/${themeId}/export.zip`} download>{T(LI.dl, "Download ZIP")}</a>
        </RibbonGroup>
        </div>
      </header>
      {!canEdit && <Banner tone="danger" role="status" className="ro-banner">You can look at this theme but not change it.</Banner>}
      <Toast msg={toast.msg} />
      {report && (
        <Banner tone={report.ok ? "ok" : "danger"} role="status">
          {report.ok ? "✓ Passes Ghost's theme validator" : `✗ ${report.errors.length} validator error(s): ${report.errors.map((e) => e.rule).join("; ")}`}
          {report.warnings.length > 0 && <span className="muted"> · {report.warnings.length} warning(s)</span>}
          {report.buildWarnings.map((w) => <div key={w} className="muted small">{w}</div>)}
        </Banner>
      )}
      <div className={"body" + (tool ? " tool" : "") + (panels.left ? "" : " no-left") + (panels.right ? "" : " no-right")}>
        <aside className={"left" + (canEdit ? "" : " ro")}>
          <div className="lscroll">
          <h3>Pages</h3>
          <ul className="pages">{PAGES.map((p) => (
            <li key={p}><button /* ui-raw: sidebar page row, styled by the list */ aria-current={p === page} className={p === page ? "on" : ""} onClick={() => { setPage(p); setSel(null); }}><span className="pi">{PAGE_ICON[p]}</span><span className="pl">{PAGE_INFO[p].label}</span><span className="muted small">{PAGE_INFO[p].addr}</span></button></li>))}</ul>
          <h3>Templates{customs.length > 0 && <span className="count">{customs.length}</span>}</h3>
          <ul className="pages">{customs.map(([slug, m]) => (
            <li key={slug}><button /* ui-raw: sidebar page row, styled by the list */ aria-current={page === `custom-${slug}`} className={page === `custom-${slug}` ? "on" : ""} onClick={() => { setPage(`custom-${slug}`); setSel(null); }}><span className="pi">{LI.tpl}</span><span className="pl">{m.name}</span><span className="muted small">{m.brand ? "own colour" : "custom"}</span></button></li>))}
            {canEdit && <li><button className="chip" onClick={async () => { const name = await promptDialog({ message: "Name this page template (for example “Landing page”)", confirmLabel: "Create" }); if (name?.trim()) { const slug = name.trim(); if (await send([{ op: "addTemplate", name: slug }])) { const next = Object.keys((await api.get<ThemeView>(`/api/themes/${themeId}`)).theme.pages).filter((k) => k.startsWith("custom-")).pop(); if (next) { setPage(next); setSel(null); } } } }}>+ New page template</button></li>}</ul>
          {canEdit && tplMeta && <div className="tplbar"><label className="color">Own accent colour<input type="color" value={tplMeta.brand || t.design.brand} onChange={(e) => void send([{ op: "setTemplateBrand", slug: tplSlug, brand: e.target.value }])} /></label>
            {tplMeta.brand && <Button variant="link" size="sm" onClick={() => void send([{ op: "setTemplateBrand", slug: tplSlug, brand: "" }])}>Use the theme colour</Button>}
            <Button variant="link" size="sm" onClick={async () => { const n = await promptDialog({ message: "Rename template", defaultValue: tplMeta.name, confirmLabel: "Rename" }); if (n?.trim()) await send([{ op: "renameTemplate", slug: tplSlug, name: n.trim() }]); }}>Rename</Button>
            <button className="link small danger" onClick={async () => { if (await confirmDialog({ message: `Delete the template “${tplMeta.name}” and its sections? (Undo with Ctrl+Z.)`, confirmLabel: "Delete", danger: true })) { if (await send([{ op: "removeTemplate", slug: tplSlug }])) { setPage("home"); setSel(null); } } }}>Delete</button>
            <p className="hint small">Choose it for a page or post in Ghost Admin: <i>Page settings → Template</i>. After you deploy, Ghost lists it as “{tplSlug.split("-").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ")}” (named from its file, custom-{tplSlug}.hbs).</p></div>}
          {canEdit && (() => {
            type PB = { image: string; effect: string; overlay: number; tone: string; position: string };
            const bg = (t as unknown as { pageBackgrounds?: Record<string, PB> }).pageBackgrounds?.[page];
            const set = (patch: Record<string, unknown>) => void send([{ op: "setPageBackground", page, background: { effect: "fixed", overlay: 35, tone: "light", position: "center", ...(bg ?? {}), ...patch } }]);
            return (
              <details className="pagebg" open={!!bg}>
                <summary>Page background{bg ? " · on" : ""}</summary>
                <ImageInput label="Picture behind this page" value={bg?.image ?? ""} siteId={view.siteId} onChange={(v) => { if (!v) void send([{ op: "setPageBackground", page, background: null }]); else set({ image: v }); }} />
                {bg && <div className="stack">
                  <label>Behaviour<select value={bg.effect} onChange={(e) => set({ effect: e.target.value })}><option value="fixed">Stays still as the page scrolls</option><option value="scroll">Scrolls with the page</option></select></label>
                  <label>Picture is<select value={bg.tone} onChange={(e) => set({ tone: e.target.value })}><option value="light">Light (text stays dark)</option><option value="dark">Dark (text turns light)</option></select></label>
                  <label>Fade over the picture: {bg.overlay}%<input type="range" min={0} max={90} step={5} key={bg.overlay} defaultValue={bg.overlay} aria-label="Fade over the picture, in percent" onPointerUp={(e) => set({ overlay: Number(e.currentTarget.value) })} onKeyUp={(e) => set({ overlay: Number(e.currentTarget.value) })} /></label>
                  <label>Focus<select value={bg.position} onChange={(e) => set({ position: e.target.value })}>{["center", "top", "bottom", "left", "right"].map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
                  <p className="hint small">Sections whose Background is <i>None</i> (or <i>Glass</i>, a see-through blurred panel) let the picture show through as the page scrolls.</p>
                </div>}
              </details>);
          })()}
          <label className="check small leftopt" hidden={!canEdit} title="Blog, tag and author pages use one layout so it never jumps between them"><input type="checkbox" checked={t.archive === "shared"} onChange={(e) => void send([{ op: "setArchive", mode: e.target.checked ? "shared" : "own" }])} /> Tag &amp; author pages share the Blog layout</label>
          <h3>Global</h3>
          <ul className="sections">
            <SectionRow s={t.header} meta={meta} active={selected?.id === t.header.id} onClick={() => setSel({ kind: "section", id: t.header.id })} />
            <SectionRow s={t.footer} meta={meta} active={selected?.id === t.footer.id} onClick={() => setSel({ kind: "section", id: t.footer.id })} />
          </ul>
          <h3>Sections<span className="count">{list.length}</span></h3>
          <ul className="sections">
            {sharedHere && <li className="muted small">Everything below the header follows the Blog layout. Edit it on the Blog page.</li>}
            {(sharedHere ? list.filter((x) => x.type === "archive-header") : list).map((s, i) => (<Fragment key={s.id}>
              <SectionRow s={s} meta={meta} active={selected?.id === s.id} onClick={() => setSel({ kind: "section", id: s.id })} onContext={(e) => { e.preventDefault(); setSel({ kind: "section", id: s.id }); setMenu({ x: e.clientX, y: e.clientY, id: s.id }); }}
                drag={!canEdit ? undefined : { dragging: dragId === s.id, onStart: () => setDragId(s.id), onEnd: () => setDragId(null), onDrop: () => { if (dragId && dragId !== s.id) void send([{ op: "moveSection", page, id: dragId, index: i }]); setDragId(null); } }}>
                <button className="ib" aria-label="Move up" disabled={i === 0} title="Move up" onClick={(e) => { e.stopPropagation(); void send([{ op: "moveSection", page, id: s.id, index: i - 1 }]); }}>{LI.up}</button>
                <button className="ib" aria-label="Move down" disabled={i === list.length - 1} title="Move down" onClick={(e) => { e.stopPropagation(); void send([{ op: "moveSection", page, id: s.id, index: i + 1 }]); }}>{LI.down}</button>
                <button className="ib" aria-label="Duplicate" title="Duplicate" onClick={(e) => { e.stopPropagation(); void send([{ op: "duplicateSection", page, id: s.id }]); }}>{LI.dup}</button>
                <button className="ib danger" aria-label="Delete" title="Delete (undo with Ctrl+Z)" onClick={(e) => { e.stopPropagation(); void send([{ op: "removeSection", page, id: s.id }]); }}>{LI.del}</button>
              </SectionRow>
              {selected?.id === s.id && <Layers section={s} meta={meta.find((m) => m.type === s.type)} label={itemLabel} onItems={(k, items) => setItems(s, k, items)} />}
            </Fragment>))}
            {!list.length && !sharedHere && <li className="muted">Empty page.</li>}
          </ul>
          {!sharedHere && canEdit && <details className="add" open={dlg.isOpen("add")} onToggle={(e) => dlg.set("add", (e.currentTarget as HTMLDetailsElement).open)}><summary>+ Add section</summary>
            {dlg.isOpen("add") && <>
            {mine.filter((x) => addable.some((m) => m.type === x.type)).length > 0 && <h4 className="muted small">Wardrobe</h4>}
            {mine.filter((x) => addable.some((m) => m.type === x.type)).map((x) => <Button key={x.id} title={`Double-click to add ${addAt.label}`} onClick={(e) => addClick(e, x.type, x.settings)} onDoubleClick={(e) => addClick(e, x.type, x.settings, true)}>★ {x.name}</Button>)}
            <p className="muted small add-hint">Double-click (or tap +) to add {addAt.label}.</p>
            {(() => { const groups = libraryGroups(addable); return <>
              <p className="small add-all"><Button variant="link" onClick={() => setClosedGroups(new Set(groups.map(([c]) => c)))}>Collapse all</Button> · <Button variant="link" onClick={() => setClosedGroups(new Set())}>Expand all</Button></p>
              {groups.map(([cat, items]) => <details key={cat} className="add-group" open={!closedGroups.has(cat)} onToggle={(e) => { const open = (e.currentTarget as HTMLDetailsElement).open; setClosedGroups((prev) => { if (open !== prev.has(cat)) return prev; const n = new Set(prev); if (open) n.delete(cat); else n.add(cat); return n; }); }}>
                <summary className="muted small">{cat} <span className="count">{items.length}</span></summary>
                {items.map((m) => <div key={m.type} className="add-row"><Button title={`Double-click to add ${addAt.label}`} onClick={(e) => addClick(e, m.type, undefined)} onDoubleClick={(e) => addClick(e, m.type, undefined, true)}>{m.label}</Button><button className="add-plus" aria-label={`Add ${m.label} ${addAt.label}`} title={`Add ${addAt.label}`} onClick={() => insertAt(m.type, undefined, addAt.index)}>+</button></div>)}
              </details>)}
            </>; })()}
            </>}
          </details>}
          </div>
          <div className="lfoot">
            {!sharedHere && canEdit && <button className="primary pk-open" onClick={() => dlg.open("picker")}>{LI.grid} Browse sections…</button>}
            <button /* ui-raw: sidebar row, styled by the list */ className={sel?.kind === "design" ? "on" : ""} onClick={() => setSel({ kind: "design" })}>{LI.palette} Design system…</button>
          </div>
        </aside>
        <main className="center-pane" ref={paneRef} hidden={!!tool}>
          <div className="scaled" style={{ width: device === "phone" ? 390 : fit < 1 ? DESKTOP_W * fit : "100%" }} /* ui-dynamic: follows the zoom */>
            <iframe ref={frame} onLoad={onFrameLoad} title="Preview" className={device} sandbox="allow-scripts allow-same-origin allow-forms"
              style={fit < 1 ? { width: DESKTOP_W, height: scaledFrameHeight(fit), transform: `scale(${fit})`, transformOrigin: "0 0" } : undefined}
              src={`/api/themes/${themeId}/preview/${page}?v=${view.head}${device === "desktop" && fit < 1 ? `&vh=${DESKTOP_VIEWPORT_H}` : ""}${dataMode === "site" ? "&data=site" : ""}`} />
          </div>
        </main>
        <aside className="right" hidden={!!tool}><fieldset disabled={!canEdit} className="ro-set">
          {sel?.kind === "design" && <DesignPanel design={t.design} themeId={themeId} onRefresh={() => session.refresh()} onChange={(patch) => send([{ op: "updateDesign", patch }])} />}
          {selected && <SettingsPanel key={selected.id + ":" + panelGen.current} siteId={view.siteId} crumb={pageOf(selected.id) ?? "Global"} section={selected} onCopyStyle={() => copyStyle(selected)} onPasteStyle={styleClip.current ? () => pasteStyle(selected) : undefined} onSave={selected.type !== "header" && selected.type !== "footer" ? () => saveMine(selected) : undefined} meta={meta.find((m) => m.type === selected.type)} onChange={async (settings) => { panelEdit.current = true; const ok = await send([{ op: "updateSection", id: selected.id, settings }]); if (!ok) panelEdit.current = false; return ok; }} />}
          {!sel && <p className="muted pad">Click a section in the preview or the list to {canEdit ? "edit" : "look at"} it.</p>}
        </fieldset></aside>
        {tool === "images" && <ImagesPanel siteId={view.siteId} onClose={() => setTool(null)} />}
        {tool === "forms" && <FormsPanel themeId={themeId} onClose={() => setTool(null)} />}
        {tool === "phone" && (<PhoneCheckPanel themeId={themeId} version={view.head} pages={[...PAGES.map((p) => [p, PAGE_INFO[p].label] as [string, string]), ...customs.map(([slug, m]) => [`custom-${slug}`, m.name] as [string, string])]}
        onShow={(pg, id) => { setTool(null); setPage(pg); setSel(id ? { kind: "section", id } : null); }} onClose={() => setTool(null)} />)}
      </div>
      {menu && (() => {
        const sec = allSections.find((x) => x.id === menu.id); const pg = pageOf(menu.id); const isPage = !!pg && sec;
        const act = (fn: () => void) => () => { setMenu(null); fn(); };
        return (
          <MenuList className="ctx" label="Section menu" onClose={() => setMenu(null)} style={{ left: Math.min(menu.x, innerWidth / zoomRef.current - 200), top: Math.min(menu.y, innerHeight / zoomRef.current - 260) }} /* ui-dynamic: placed at the pointer */>
            <li role="menuitem" tabIndex={-1} onClick={act(() => setSel({ kind: "section", id: menu.id }))}>Edit settings</li>
            {isPage && <>
              <li role="menuitem" tabIndex={-1} onClick={act(() => moveSec(menu.id, -1))}>Move up</li><li role="menuitem" tabIndex={-1} onClick={act(() => moveSec(menu.id, 1))}>Move down</li>
              <li role="menuitem" tabIndex={-1} onClick={act(() => void send([{ op: "duplicateSection", page: pg, id: menu.id }]))}>Duplicate</li>
              <li role="menuitem" tabIndex={-1} onClick={act(() => { setClip({ type: sec!.type, settings: sec!.settings }); toast.ok("Section copied"); })}>Copy</li>
            </>}
            {clip.current && meta.find((m) => m.type === clip.current!.type)?.pages.some((p) => p === "*" || p === page) && <li role="menuitem" tabIndex={-1} onClick={act(() => void insertAt(clip.current!.type, clip.current!.settings, pg === page ? list.findIndex((x) => x.id === menu.id) + 1 : undefined))}>Paste below</li>}
            <li role="menuitem" tabIndex={-1} onClick={act(() => copyStyle(sec!))}>Copy style</li>
            {styleClip.current && <li role="menuitem" tabIndex={-1} onClick={act(() => pasteStyle(sec!))}>Paste style</li>}
            {isPage && <li role="menuitem" tabIndex={-1} onClick={act(() => void saveMine(sec!))}>Save to Wardrobe</li>}
            {isPage && <li role="menuitem" tabIndex={-1} className="danger" onClick={act(() => { void send([{ op: "removeSection", page: pg, id: menu.id }]); setSel(null); })}>Delete</li>}
          </MenuList>);
      })()}
      {dlg.isOpen("picker") && !sharedHere && <SectionPicker themeId={themeId} page={page} rev={view.head} sections={addable} groups={libraryGroups(addable)} mine={mine} where={addAt.label} onAdd={(type, settings) => void insertAt(type, settings, addAt.index)} onClose={() => dlg.close("picker")} />}
      {dlg.isOpen("words") && <StringsModal strings={t.strings} onClose={() => dlg.close("words")} onSave={async (cmds) => { if (await send(cmds)) { dlg.close("words"); toast.ok("Words updated"); } }} />}
      {dlg.isOpen("assistant") && <AssistantPanel themeId={themeId} brief={t.brief} onTheme={(v) => session.replace(v)} onClose={() => dlg.close("assistant")} />}
      {dlg.isOpen("settings") && view.siteId && <GhostSettingsModal siteId={view.siteId} onClose={() => dlg.close("settings")} onDone={(m) => toast.ok(m)} />}
      {dlg.isOpen("site") && <SiteModal theme={t} siteId={view.siteId} onClose={() => dlg.close("site")} onSave={async (cmds) => { if (await send(cmds)) { dlg.close("site"); toast.ok("Saved — pushed to Ghost on the next deploy"); } }} />}
      {dlg.isOpen("help") && (
        <Modal label="Keyboard shortcuts" onClose={() => dlg.close("help")} size="sm">
          <h2>Keyboard shortcuts</h2>
          <table className="keys"><tbody>
            {[["Double-click text", "Edit in place"], ["Ctrl/⌘ + Z", "Undo"], ["Ctrl/⌘ + Shift + Z", "Redo"], ["Ctrl/⌘ + C / V", "Copy / paste section"], ["Ctrl/⌘ + D", "Duplicate section"], ["Delete / Backspace", "Remove section"], ["Right-click", "Section menu"], ["↑ ↓ Home End", "Move in a menu"], ["Esc", "Close the top layer, else deselect"], ["?", "This sheet"]].map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>)}
          </tbody></table><Button onClick={() => dlg.close("help")}>Close</Button></Modal>
      )}
      {versions && (
        <Modal label="Version history" onClose={() => session.closeVersions()} size="sm">
          <h2>Version history</h2>
          <Button onClick={async () => { const label = await promptDialog({ message: "Label (optional)", confirmLabel: "Save version" }); if (label === null) return; await session.saveVersion(label || undefined); }}>Save a version now</Button>
          <ul className="list">{versions.map((v) => <li key={v.id}><span>{v.label || v.kind}</span><span className="muted">{new Date(v.created).toLocaleString()}</span>
            <Button onClick={async () => { if (await confirmDialog({ message: "Restore this version? Your current state stays in undo history.", confirmLabel: "Restore" })) await session.restoreVersion(v.id); }}>Restore</Button></li>)}
            {!versions.length && <EmptyState as="li">No saved versions yet. One is saved on every deploy.</EmptyState>}</ul>
          <Button onClick={() => session.closeVersions()}>Close</Button></Modal>
      )}
      {applyTo && (
        <Modal label="Apply template to a site" onClose={() => setApplyTo(null)} size="sm">
          <h2>Apply to a site</h2>
          <p className="muted small">The site gets its own copy of this template’s current design. Later changes to either one do not change the other.</p>
          <label>Site<select value={applyTo.siteId} onChange={(e) => setApplyTo({ ...applyTo, siteId: e.target.value })}>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Name of the site’s theme<input value={applyTo.name} onChange={(e) => setApplyTo({ ...applyTo, name: e.target.value })} /></label>
          <div className="row"><Button variant="primary" disabled={applyTo.busy || !applyTo.siteId || !applyTo.name.trim()} onClick={async () => { setApplyTo({ ...applyTo, busy: true }); try { const r = await api.post<{ id: string }>(`/api/themes/${themeId}/apply`, { siteId: applyTo.siteId, name: applyTo.name.trim() }); location.hash = `/theme/${r.id}`; } catch (x) { toast.err(x); setApplyTo({ ...applyTo, busy: false }); } }}>{applyTo.busy ? "Applying…" : "Apply"}</Button><Button onClick={() => setApplyTo(null)}>Cancel</Button></div>
        </Modal>)}
      {deploy.open && (
        <Modal label="Deploy to Ghost" onClose={() => setDeploy((d) => ({ ...d, open: false }))} size="sm" className="deploy">
            <h2>Deploy to Ghost</h2>
            <label>Site<select value={deploy.siteId} disabled onChange={(e) => setDeploy((d) => ({ ...d, siteId: e.target.value }))}><option value="">—</option>{sites.filter((s) => s.id === view.siteId).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.ghostUrl})</option>)}</select></label>
            <label className="check"><input type="checkbox" checked={deploy.activate} onChange={(e) => setDeploy((d) => ({ ...d, activate: e.target.checked }))} /> Activate after upload (replaces the live theme)</label>
            {customs.length > 0 && <label className="check"><input type="checkbox" checked={!!deploy.createPages} onChange={(e) => setDeploy((d) => ({ ...d, createPages: e.target.checked }))} /> Create a published Ghost page for each custom template ({customs.map(([, m]) => m.name).join(", ")}). An existing page with the same address (like Ghost's sample About page) keeps its content and takes the template if it has none.</label>}
            <label className="check"><input type="checkbox" checked={!!deploy.applyRoutes} onChange={(e) => setDeploy((d) => ({ ...d, applyRoutes: e.target.checked }))} /> Also apply this theme's routes (adds /blog/). Replaces the site's routing settings; the old file is backed up.</label>
            {view.siteId && <AutoDeploy themeId={themeId} disabled={!canDeploy} />}
            {deploy.liveTheme !== undefined && <p className="error">“{deploy.liveTheme}” is the live theme on this site. Deploying will replace it.</p>}
            {/* only what went wrong is listed; progress is one line */}<ol className="steps">{deploy.steps.filter((s) => s.status === "failed").map((s) => <li key={s.name} className="failed">✗ {s.name}{s.note ? ` — ${s.note}` : ""}</li>)}</ol>
            {deploy.error && !deploy.steps.some((s) => s.status === "failed" && s.note === deploy.error) && <p className="error">{deploy.error}</p>}
            {deploy.done && <p className="okmsg">{deploy.warn ? "Deployed, with warnings above (the theme is live; optional steps failed)." : "Deployed."}</p>}
            {deploy.running && <p className="muted small">Deploying{deploy.steps.find((s) => s.status === "running") ? ` (${deploy.steps.find((s) => s.status === "running")!.name})` : ""}… Running in the background — you can close this and keep editing.</p>}
            <div className="row"><Button variant="primary" disabled={deploy.running || !deploy.siteId} onClick={() => runDeploy(deploy.liveTheme !== undefined)}>{deploy.running ? "Deploying…" : deploy.liveTheme !== undefined ? "Replace and deploy" : "Deploy"}</Button>
              <Button onClick={() => setDeploy((d) => ({ ...d, open: false }))}>Close</Button></div>
          </Modal>
      )}
    </div>
  );
}

function SectionRow({ s, meta, active, onClick, onContext, children, drag }: { s: Section; meta: SectionMeta[]; active: boolean; onClick: () => void; onContext?: (e: React.MouseEvent) => void; children?: React.ReactNode; drag?: { dragging: boolean; onStart: () => void; onEnd: () => void; onDrop: () => void } }) {
  return <li className={(active ? "active " : "") + (drag?.dragging ? "dragging" : "")} onClick={onClick} onContextMenu={onContext} draggable={!!drag} onDragStart={drag?.onStart} onDragEnd={drag?.onEnd}
    onDragOver={drag ? (e) => e.preventDefault() : undefined} onDrop={drag ? (e) => { e.preventDefault(); drag.onDrop(); } : undefined}>{drag && <span className="grip" aria-hidden="true">⋮⋮</span>}<span><i className="ri" aria-hidden="true">{s.type === "header" ? LI.header : s.type === "footer" ? LI.footer : CAT_ICON[meta.find((m) => m.type === s.type)?.category ?? ""] ?? LI.section}</i>{meta.find((m) => m.type === s.type)?.label ?? s.type}</span><span className="acts">{children}</span></li>;
}

function Layers({ section, meta, label, onItems }: { section: Section; meta?: SectionMeta; label: (it: Record<string, any>, i: number) => string; onItems: (key: string, items: unknown[]) => void }) {
  const f = meta?.fields.find((x) => x.item); if (!f) return null;
  const items: Record<string, any>[] = Array.isArray(section.settings[f.key]) ? section.settings[f.key] : [];
  const swap = (i: number, j: number) => { const n = [...items]; [n[i], n[j]] = [n[j], n[i]]; onItems(f.key, n); };
  return (
    <li className="layers-wrap"><ul className="layers" aria-label={`${meta?.label} layers`}>
      {items.map((it, i) => (
        <li key={i}><span>{label(it, i)}</span><span className="acts">
          <Button disabled={i === 0} title="Move up" onClick={() => swap(i, i - 1)}>↑</Button>
          <Button disabled={i === items.length - 1} title="Move down" onClick={() => swap(i, i + 1)}>↓</Button>
          <Button disabled={items.length <= (f.item!.min ?? 0)} title="Remove" onClick={() => onItems(f.key, items.filter((_, k) => k !== i))}>✕</Button></span></li>))}
    </ul></li>);
}