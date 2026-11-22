import { ThemePicker } from "./Logo.tsx";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { fieldHint, fieldLabel } from "./fieldLabels.ts";
import { MonthPicker, PickerInput } from "./Pickers.tsx";
import { SYSTEM_FONTS, ghostFonts, uploadedStack } from "./fonts.ts";
import { api, ApiError, PAGES, type FieldInfo, type Section, type SectionMeta, type Site, type Step, type ThemeView } from "./api.ts";
import { useToast, type Focus } from "./App.tsx";
import { ImageInput, ImagesModal } from "./Images.tsx";
import { AutoDeploy } from "./AutoDeploy.tsx";
import { SectionPicker } from "./Picker.tsx";
import { contrastWarnings } from "../../../packages/core/src/contrast.ts";
import { runPageChecks, type PageFinding } from "../../../packages/core/src/pagecheck.ts";

/** Copied sections and list items live in localStorage, so they can be pasted on another page, another theme, or after a reload. */
type SecClip = { type: string; settings: Record<string, unknown> };
const loadClip = (): SecClip | null => { try { const v = JSON.parse(localStorage.getItem("gb-clip") ?? "null"); return v && typeof v.type === "string" && v.settings && typeof v.settings === "object" ? v : null; } catch { return null; } };
const saveClip = (c: SecClip) => { try { localStorage.setItem("gb-clip", JSON.stringify(c)); } catch { /* storage unavailable: the copy still works until reload */ } };
type ItemClip = { keys: string[]; item: Record<string, unknown> };
const loadItemClip = (): ItemClip | null => { try { const v = JSON.parse(localStorage.getItem("gb-clip-item") ?? "null"); return v && Array.isArray(v.keys) && v.item && typeof v.item === "object" ? v : null; } catch { return null; } };
const saveItemClip = (c: ItemClip) => { try { localStorage.setItem("gb-clip-item", JSON.stringify(c)); } catch { /* ignore */ } };
const sameKeys = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");
const IMAGE_KEYS = new Set(["image", "photo", "avatar", "bgImage", "bgPoster", "leftImage", "rightImage"]);

const PAGE_INFO: Record<string, { label: string; addr: string }> = {
  home: { label: "Home", addr: "/" }, posts: { label: "Blog", addr: "/blog/" }, post: { label: "Post", addr: "/{slug}/" }, page: { label: "Page", addr: "/{slug}/" },
  tag: { label: "Tag", addr: "/tag/{slug}/" }, author: { label: "Author", addr: "/author/{slug}/" }, error: { label: "404", addr: "Not found page" },
};
const STYLE_KEYS = ["width", "background", "bgFrom", "bgTo", "bgAngle", "bgImage", "bgVideo", "bgPoster", "bgOverlay", "bgPosition", "spaceAbove", "spaceBelow", "reveal", "hideOn"];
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
type Report = { ok: boolean; errors: { rule: string }[]; warnings: { rule: string }[]; buildWarnings: string[] };

export function Editor({ themeId, onBack, focus }: { themeId: string; onBack: () => void; focus?: Focus | null }) {
  const [view, setView] = useState<ThemeView | null>(null);
  const [meta, setMeta] = useState<SectionMeta[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [page, setPage] = useState<string>("home");
  const [sel, setSel] = useState<Selection>({ kind: "design" });
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  // View tools for small screens: hide the side panels, shrink the editor itself, and show the desktop preview scaled to fit. Remembered per browser.
  const pref = <V,>(k: string, d: V): V => { try { const v = localStorage.getItem(k); return v === null ? d : (JSON.parse(v) as V); } catch { return d; } };
  const savePref = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable: the choice lasts until reload */ } };
  const [panels, setPanelsRaw] = useState<{ left: boolean; right: boolean }>(() => pref("gb-panels", { left: true, right: true }));
  const setPanels = (v: { left: boolean; right: boolean }) => { setPanelsRaw(v); savePref("gb-panels", v); };
  const [uiZoom, setUiZoomRaw] = useState<number>(() => { const z = pref<number>("gb-ui-zoom", 100); return [100, 90, 80, 70].includes(z) ? z : 100; });
  const setUiZoom = (z: number) => { setUiZoomRaw(z); savePref("gb-ui-zoom", z); };
  const paneRef = useRef<HTMLElement>(null); const [paneW, setPaneW] = useState(0); const fitRef = useRef(1); const zoomRef = useRef(1);
  const [report, setReport] = useState<Report | null>(null);
  const [deploy, setDeploy] = useState<{ open: boolean; running: boolean; steps: Step[]; error?: string; siteId: string; activate: boolean; applyRoutes?: boolean; createPages?: boolean; liveTheme?: string; warn?: boolean; done?: boolean }>({ open: false, running: false, steps: [], siteId: "", activate: true });
  const [mine, setMine] = useState<{ id: string; name: string; type: string; settings: Record<string, unknown> }[]>([]);
  const [versions, setVersions] = useState<{ id: string; kind: string; label: string | null; created: number }[] | null>(null);
  const [help, setHelp] = useState(false);
  const [siteOpen, setSiteOpen] = useState(false);
  const [gsOpen, setGsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false); const [phoneOpen, setPhoneOpen] = useState(false);
  const [formsOpen, setFormsOpen] = useState(false);
  const [strOpen, setStrOpen] = useState(false);
  const [imgOpen, setImgOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [dataMode, setDataMode] = useState<"sample" | "site">("sample");
  const styleClip = useRef<Record<string, unknown> | null>(null);
  const [scheme, setScheme] = useState<"auto" | "light" | "dark">("auto");
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const clip = useRef<SecClip | null>(loadClip());
  const setClip = (c: SecClip) => { clip.current = c; saveClip(c); };
  const toast = useToast();
  const frame = useRef<HTMLIFrameElement>(null);
  // Keep the place in the preview across reloads: which section is selected and where it sits in the viewport (or the raw scroll offset).
  const anchor = useRef<{ page: string; id: string | null; top: number; y: number } | null>(null);
  const selIdRef = useRef<string | null>(null); const pageRef = useRef(page); pageRef.current = page;
  // The settings panel only starts over when a change came from somewhere other than the panel itself (undo, paste style, assistant…); its own edits keep its open groups, items and focus.
  const panelEdit = useRef(false); const lastHead = useRef<number | null>(null); const panelGen = useRef(0);
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});

  useEffect(() => { void (async () => {
    try {
      const [v, m, s] = await Promise.all([api.get<ThemeView>(`/api/themes/${themeId}`), api.get<SectionMeta[]>("/api/sections"), api.get<Site[]>("/api/sites")]);
      setMine(await api.get("/api/my-sections"));
      setView(v); setMeta(m); setSites(s); setDeploy((d) => ({ ...d, siteId: v.siteId ?? s[0]?.id ?? "" }));
      // Coming from an SEO audit issue: show the page, and select the element that causes it (FR-SEO-05).
      if (focus && (PAGES as readonly string[]).includes(focus.page)) {
        setPage(focus.page);
        if (focus.find) { const r = await api.post<{ id: string | null; note: string }>(`/api/themes/${themeId}/focus`, { page: focus.page, find: focus.find }); if (r.id) { setSel({ kind: "section", id: r.id }); toast.ok(r.note); } else toast.ok("Couldn't pinpoint it in this theme, so the page is shown instead."); }
      }
    } catch (e) { toast.err(e); }
  })(); }, [themeId]);

  const send = useCallback(async (commands: unknown[]) => {
    try { setView(await api.post<ThemeView>(`/api/themes/${themeId}/commands`, { commands })); setReport(null); return true; }
    catch (e) { toast.err(e); return false; }
  }, [themeId]);
  const hist = async (dir: "undo" | "redo") => { try { setView(await api.post<ThemeView>(`/api/themes/${themeId}/${dir}`)); setReport(null); } catch (e) { toast.err(e); } };

  const loaded = !!view;
  useEffect(() => { const el = paneRef.current; if (!el) return; const ro = new ResizeObserver(() => setPaneW(el.clientWidth)); ro.observe(el); setPaneW(el.clientWidth); return () => ro.disconnect(); }, [loaded]);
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

  const lastAdd = useRef(0);
  const [closedGroups, setClosedGroupsRaw] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem("gb-closed-groups") ?? "[]")); } catch { return new Set(); } });
  const setClosedGroups = (v: Set<string> | ((p: Set<string>) => Set<string>)) => setClosedGroupsRaw((p) => { const n = typeof v === "function" ? v(p) : v; try { localStorage.setItem("gb-closed-groups", JSON.stringify([...n])); } catch { /* storage unavailable */ } return n; });
  if (!view) return <div className="center">Loading…</div>;
  const DESKTOP_W = 1280; const avail = Math.max(0, paneW - 32);
  const fit = device === "desktop" && avail > 0 && avail < DESKTOP_W ? avail / DESKTOP_W : 1; // narrower than a desktop: lay the page out at desktop width and shrink it, so the theme shows its desktop design
  fitRef.current = fit; zoomRef.current = uiZoom / 100;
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
    if (tgt?.matches?.("input,textarea,select") || tgt?.isContentEditable) return;
    const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase();
    if (mod && k === "z") { e.preventDefault(); void hist(e.shiftKey ? "redo" : "undo"); return; }
    if (k === "?" ) { setHelp((h) => !h); return; }
    if (k === "escape") { setHelp(false); setSel(null); return; }
    const cur = selected && pageOf(selected.id) === page ? selected : undefined;
    if (mod && k === "c" && cur) { setClip({ type: cur.type, settings: cur.settings }); toast.ok("Section copied"); e.preventDefault(); }
    else if (mod && k === "v" && clip.current) { e.preventDefault(); const i = cur ? list.findIndex((x) => x.id === cur.id) + 1 : undefined; if (meta.find((m) => m.type === clip.current!.type)?.pages.some((p) => p === "*" || p === page)) void insertAt(clip.current.type, clip.current.settings, i); else toast.err(new Error("That section can't be placed on this page")); }
    else if (mod && k === "d" && cur) { e.preventDefault(); void send([{ op: "duplicateSection", page, id: cur.id }]); }
    else if ((k === "delete" || k === "backspace") && cur) { e.preventDefault(); void send([{ op: "removeSection", page, id: cur.id }]); setSel(null); }
  };
  const setItems = (sec: Section, key: string, items: unknown[]) => send([{ op: "updateSection", id: sec.id, settings: { [key]: items } }]);
  const itemLabel = (it: Record<string, any>, i: number) => String(Object.values(it).find((v) => typeof v === "string" && v.trim()) ?? `Item ${i + 1}`).slice(0, 28);
  const moveSec = (id: string, d: number) => { const pg = pageOf(id); if (!pg) return; const i = t.pages[pg].findIndex((x) => x.id === id); const j = i + d; if (j >= 0 && j < t.pages[pg].length) void send([{ op: "moveSection", page: pg, id, index: j }]); };
  const copyStyle = (sec: Section) => { styleClip.current = Object.fromEntries(STYLE_KEYS.filter((k) => sec.settings[k] !== undefined).map((k) => [k, sec.settings[k]])); toast.ok("Style copied"); };
  const pasteStyle = (sec: Section) => { if (styleClip.current) void send([{ op: "updateSection", id: sec.id, settings: styleClip.current }]); };
  const openVersions = async () => setVersions(await api.get(`/api/themes/${themeId}/versions`));
  const saveMine = async (sec: Section) => {
    const name = prompt("Name for this saved section", meta.find((m) => m.type === sec.type)?.label ?? sec.type); if (!name) return;
    try { await api.post("/api/my-sections", { name, type: sec.type, settings: sec.settings }); setMine(await api.get("/api/my-sections")); toast.ok("Saved to Wardrobe"); } catch (e) { toast.err(e); }
  };

  const validate = async () => { try { setReport(await api.post<Report>(`/api/themes/${themeId}/validate`)); } catch (e) { toast.err(e); } };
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
        <div className="bar-main">
        <button onClick={onBack}>← Themes</button>
        <b className="name">{t.name}</b>
        {canEdit && <button className="link small" title="Rename theme" aria-label="Rename theme" onClick={async () => { const n = prompt("Rename theme", t.name); if (n?.trim() && n.trim() !== t.name) await send([{ op: "rename", name: n.trim().slice(0, 80) }]); }}>Rename</button>}
        <span className="sp" />
        <button disabled={!canEdit || !view.canUndo} onClick={() => hist("undo")} title="Undo (Ctrl+Z)">↶</button>
        <button disabled={!canEdit || !view.canRedo} onClick={() => hist("redo")} title="Redo (Ctrl+Shift+Z)">↷</button>
        {view.siteId && <select value={dataMode} title="Preview data" onChange={async (e) => {
          const m = e.target.value as "sample" | "site";
          if (m === "site") { try { const r = await api.get<{ posts: number; title: string }>(`/api/sites/${view.siteId}/preview-data`); toast.ok(`Using “${r.title}” — ${r.posts} post(s)`); } catch (x) { toast.err(x); return; } }
          setDataMode(m);
        }}><option value="sample">Sample data</option><option value="site">Live site data</option></select>}
        <select value={scheme} onChange={(e) => setScheme(e.target.value as any)} title="Preview colour scheme"><option value="auto">Auto</option><option value="light">Light</option><option value="dark">Dark</option></select>
        <select value={device} onChange={(e) => setDevice(e.target.value as any)}><option value="desktop">Desktop</option><option value="phone">Phone</option></select>
        <button className="tool vt" aria-pressed={panels.left} title={panels.left ? "Hide the pages and sections panel" : "Show the pages and sections panel"} onClick={() => setPanels({ ...panels, left: !panels.left })}>{T(LI.panelL, "Sections panel")}</button>
        <button className="tool vt" aria-pressed={panels.right} title={panels.right ? "Hide the settings panel" : "Show the settings panel"} onClick={() => setPanels({ ...panels, right: !panels.right })}>{T(LI.panelR, "Settings panel")}</button>
        <select aria-label="Editor size" title="Shrink the editor to fit a small screen" value={uiZoom} onChange={(e) => setUiZoom(Number(e.target.value))}>{[100, 90, 80, 70].map((z) => <option key={z} value={z}>Editor {z}%</option>)}</select>
        {canEdit && <button className="tool" title="Assistant" onClick={() => setAiOpen((o) => !o)} aria-pressed={aiOpen}>{T(LI.spark, "✨ Assistant")}</button>}
        <i className="vr" aria-hidden="true" />
        {canEdit && <><button className="tool" title="Images" onClick={() => setImgOpen(true)}>{T(LI.media, "Images")}</button>
        <button className="tool" title="Forms" onClick={() => setFormsOpen(true)}>{T(LI.form, "Forms")}</button>
        <button className="tool" title="Words" onClick={() => setStrOpen(true)}>{T(LI.words, "Words")}</button>
        <button className="tool" title="Menu & redirects" onClick={() => setSiteOpen(true)}>{T(LI.menu, "Menu & redirects")}</button></>}
        {view.siteId && canDeploy && <button className="tool" title="Ghost settings" onClick={() => setGsOpen(true)}>{T(LI.gear, "Ghost settings")}</button>}
        {canEdit && <button className="tool" title="History" onClick={openVersions}>{T(LI.clock, "History")}</button>}
        <button className="tool" onClick={() => setHelp(true)} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">{LI.help}</button>
        <ThemePicker className="tool" />
        <i className="vr" aria-hidden="true" />
        <button className="tool" title="Validate against Ghost's theme checker" onClick={validate}>{T(LI.check, "Validate")}</button>
        <button className="tool" onClick={() => setPhoneOpen(true)} title="Check every page at phone size">{T(LI.phone, "Phone check")}</button>
        </div>
        <div className="bar-end">
        <a className="btn tool" title="Download ZIP" href={`/api/themes/${themeId}/export.zip`} download>{T(LI.dl, "Download ZIP")}</a>
        <button className="primary" disabled={!canDeploy} title={canDeploy ? undefined : "Ask a site manager to deploy"} onClick={() => setDeploy((d) => ({ ...d, open: true }))}>Deploy</button>
        </div>
      </header>
      {!canEdit && <div className="banner bad ro-banner" role="status">You can look at this theme but not change it.</div>}
      {toast.msg && <div className={toast.msg.err ? "toast err" : "toast"}>{toast.msg.text}</div>}
      {report && (
        <div className={report.ok ? "banner ok" : "banner bad"}>
          {report.ok ? "✓ Passes Ghost's theme validator" : `✗ ${report.errors.length} validator error(s): ${report.errors.map((e) => e.rule).join("; ")}`}
          {report.warnings.length > 0 && <span className="muted"> · {report.warnings.length} warning(s)</span>}
          {report.buildWarnings.map((w) => <div key={w} className="muted small">{w}</div>)}
        </div>
      )}
      <div className={"body" + (panels.left ? "" : " no-left") + (panels.right ? "" : " no-right")}>
        <aside className={"left" + (canEdit ? "" : " ro")}>
          <div className="lscroll">
          <h3>Pages</h3>
          <ul className="pages">{PAGES.map((p) => (
            <li key={p}><button aria-current={p === page} className={p === page ? "on" : ""} onClick={() => { setPage(p); setSel(null); }}><span className="pi">{PAGE_ICON[p]}</span><span className="pl">{PAGE_INFO[p].label}</span><span className="muted small">{PAGE_INFO[p].addr}</span></button></li>))}</ul>
          <h3>Templates{customs.length > 0 && <span className="count">{customs.length}</span>}</h3>
          <ul className="pages">{customs.map(([slug, m]) => (
            <li key={slug}><button aria-current={page === `custom-${slug}`} className={page === `custom-${slug}` ? "on" : ""} onClick={() => { setPage(`custom-${slug}`); setSel(null); }}><span className="pi">{LI.tpl}</span><span className="pl">{m.name}</span><span className="muted small">{m.brand ? "own colour" : "custom"}</span></button></li>))}
            {canEdit && <li><button className="chip" onClick={async () => { const name = prompt("Name this page template (for example “Landing page”)"); if (name?.trim()) { const slug = name.trim(); if (await send([{ op: "addTemplate", name: slug }])) { const next = Object.keys((await api.get<ThemeView>(`/api/themes/${themeId}`)).theme.pages).filter((k) => k.startsWith("custom-")).pop(); if (next) { setPage(next); setSel(null); } } } }}>+ New page template</button></li>}</ul>
          {canEdit && tplMeta && <div className="tplbar"><label className="color">Own accent colour<input type="color" value={tplMeta.brand || t.design.brand} onChange={(e) => void send([{ op: "setTemplateBrand", slug: tplSlug, brand: e.target.value }])} /></label>
            {tplMeta.brand && <button className="link small" onClick={() => void send([{ op: "setTemplateBrand", slug: tplSlug, brand: "" }])}>Use the theme colour</button>}
            <button className="link small" onClick={async () => { const n = prompt("Rename template", tplMeta.name); if (n?.trim()) await send([{ op: "renameTemplate", slug: tplSlug, name: n.trim() }]); }}>Rename</button>
            <button className="link small danger" onClick={async () => { if (confirm(`Delete the template “${tplMeta.name}” and its sections? (Undo with Ctrl+Z.)`)) { if (await send([{ op: "removeTemplate", slug: tplSlug }])) { setPage("home"); setSel(null); } } }}>Delete</button>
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
          {!sharedHere && canEdit && <details className="add" open={addOpen} onToggle={(e) => setAddOpen((e.currentTarget as HTMLDetailsElement).open)}><summary>+ Add section</summary>
            {addOpen && <>
            {mine.filter((x) => addable.some((m) => m.type === x.type)).length > 0 && <h4 className="muted small">Wardrobe</h4>}
            {mine.filter((x) => addable.some((m) => m.type === x.type)).map((x) => <button key={x.id} title={`Double-click to add ${addAt.label}`} onClick={(e) => addClick(e, x.type, x.settings)} onDoubleClick={(e) => addClick(e, x.type, x.settings, true)}>★ {x.name}</button>)}
            <p className="muted small add-hint">Double-click (or tap +) to add {addAt.label}.</p>
            {(() => { const groups = libraryGroups(addable); return <>
              <p className="small add-all"><button className="link" onClick={() => setClosedGroups(new Set(groups.map(([c]) => c)))}>Collapse all</button> · <button className="link" onClick={() => setClosedGroups(new Set())}>Expand all</button></p>
              {groups.map(([cat, items]) => <details key={cat} className="add-group" open={!closedGroups.has(cat)} onToggle={(e) => { const open = (e.currentTarget as HTMLDetailsElement).open; setClosedGroups((prev) => { if (open !== prev.has(cat)) return prev; const n = new Set(prev); if (open) n.delete(cat); else n.add(cat); return n; }); }}>
                <summary className="muted small">{cat} <span className="count">{items.length}</span></summary>
                {items.map((m) => <div key={m.type} className="add-row"><button title={`Double-click to add ${addAt.label}`} onClick={(e) => addClick(e, m.type, undefined)} onDoubleClick={(e) => addClick(e, m.type, undefined, true)}>{m.label}</button><button className="add-plus" aria-label={`Add ${m.label} ${addAt.label}`} title={`Add ${addAt.label}`} onClick={() => insertAt(m.type, undefined, addAt.index)}>+</button></div>)}
              </details>)}
            </>; })()}
            </>}
          </details>}
          </div>
          <div className="lfoot">
            {!sharedHere && canEdit && <button className="primary pk-open" onClick={() => setPickerOpen(true)}>{LI.grid} Browse sections…</button>}
            <button className={sel?.kind === "design" ? "on" : ""} onClick={() => setSel({ kind: "design" })}>{LI.palette} Design system…</button>
          </div>
        </aside>
        <main className="center-pane" ref={paneRef}>
          <div className="scaled" style={{ width: device === "phone" ? 390 : fit < 1 ? DESKTOP_W * fit : "100%" }}>
            <iframe ref={frame} onLoad={onFrameLoad} title="Preview" className={device} sandbox="allow-scripts allow-same-origin allow-forms"
              style={fit < 1 ? { width: DESKTOP_W, height: `${100 / fit}%`, transform: `scale(${fit})`, transformOrigin: "0 0" } : undefined}
              src={`/api/themes/${themeId}/preview/${page}?v=${view.head}${dataMode === "site" ? "&data=site" : ""}`} />
          </div>
        </main>
        <aside className="right"><fieldset disabled={!canEdit} className="ro-set">
          {sel?.kind === "design" && <DesignPanel design={t.design} themeId={themeId} onRefresh={async () => setView(await api.get<ThemeView>(`/api/themes/${themeId}`))} onChange={(patch) => send([{ op: "updateDesign", patch }])} />}
          {selected && <SettingsPanel key={selected.id + ":" + panelGen.current} siteId={view.siteId} crumb={pageOf(selected.id) ?? "Global"} section={selected} onCopyStyle={() => copyStyle(selected)} onPasteStyle={styleClip.current ? () => pasteStyle(selected) : undefined} onSave={selected.type !== "header" && selected.type !== "footer" ? () => saveMine(selected) : undefined} meta={meta.find((m) => m.type === selected.type)} onChange={async (settings) => { panelEdit.current = true; const ok = await send([{ op: "updateSection", id: selected.id, settings }]); if (!ok) panelEdit.current = false; return ok; }} />}
          {!sel && <p className="muted pad">Click a section in the preview or the list to {canEdit ? "edit" : "look at"} it.</p>}
        </fieldset></aside>
      </div>
      {menu && (() => {
        const sec = allSections.find((x) => x.id === menu.id); const pg = pageOf(menu.id); const isPage = !!pg && sec;
        const act = (fn: () => void) => () => { setMenu(null); fn(); };
        return (
          <ul className="ctx" style={{ left: Math.min(menu.x, innerWidth / zoomRef.current - 200), top: Math.min(menu.y, innerHeight / zoomRef.current - 260) }} role="menu" onClick={(e) => e.stopPropagation()}>
            <li role="menuitem" onClick={act(() => setSel({ kind: "section", id: menu.id }))}>Edit settings</li>
            {isPage && <>
              <li role="menuitem" onClick={act(() => moveSec(menu.id, -1))}>Move up</li><li role="menuitem" onClick={act(() => moveSec(menu.id, 1))}>Move down</li>
              <li role="menuitem" onClick={act(() => void send([{ op: "duplicateSection", page: pg, id: menu.id }]))}>Duplicate</li>
              <li role="menuitem" onClick={act(() => { setClip({ type: sec!.type, settings: sec!.settings }); toast.ok("Section copied"); })}>Copy</li>
            </>}
            {clip.current && meta.find((m) => m.type === clip.current!.type)?.pages.some((p) => p === "*" || p === page) && <li role="menuitem" onClick={act(() => void insertAt(clip.current!.type, clip.current!.settings, pg === page ? list.findIndex((x) => x.id === menu.id) + 1 : undefined))}>Paste below</li>}
            <li role="menuitem" onClick={act(() => copyStyle(sec!))}>Copy style</li>
            {styleClip.current && <li role="menuitem" onClick={act(() => pasteStyle(sec!))}>Paste style</li>}
            {isPage && <li role="menuitem" onClick={act(() => void saveMine(sec!))}>Save to Wardrobe</li>}
            {isPage && <li role="menuitem" className="danger" onClick={act(() => { void send([{ op: "removeSection", page: pg, id: menu.id }]); setSel(null); })}>Delete</li>}
          </ul>);
      })()}
      {pickerOpen && !sharedHere && <SectionPicker themeId={themeId} page={page} rev={view.head} sections={addable} groups={libraryGroups(addable)} mine={mine} where={addAt.label} onAdd={(type, settings) => void insertAt(type, settings, addAt.index)} onClose={() => setPickerOpen(false)} />}
      {imgOpen && <ImagesModal siteId={view.siteId} onClose={() => setImgOpen(false)} />}
      {strOpen && <StringsModal strings={t.strings} onClose={() => setStrOpen(false)} onSave={async (cmds) => { if (await send(cmds)) { setStrOpen(false); toast.ok("Words updated"); } }} />}
      {formsOpen && <FormsModal themeId={themeId} onClose={() => setFormsOpen(false)} />}
      {phoneOpen && <PhoneCheck themeId={themeId} version={view.head} pages={[...PAGES.map((p) => [p, PAGE_INFO[p].label] as [string, string]), ...customs.map(([slug, m]) => [`custom-${slug}`, m.name] as [string, string])]}
        onShow={(pg, id) => { setPhoneOpen(false); setPage(pg); setSel(id ? { kind: "section", id } : null); }} onClose={() => setPhoneOpen(false)} />}
      {aiOpen && <AssistantPanel themeId={themeId} onTheme={(v) => { setView(v); setReport(null); }} onClose={() => setAiOpen(false)} />}
      {gsOpen && view.siteId && <GhostSettingsModal siteId={view.siteId} onClose={() => setGsOpen(false)} onDone={(m) => toast.ok(m)} />}
      {siteOpen && <SiteModal theme={t} siteId={view.siteId} onClose={() => setSiteOpen(false)} onSave={async (cmds) => { if (await send(cmds)) { setSiteOpen(false); toast.ok("Saved — pushed to Ghost on the next deploy"); } }} />}
      {help && (
        <div className="modal" onClick={() => setHelp(false)}><div className="card narrow" onClick={(e) => e.stopPropagation()}>
          <h2>Keyboard shortcuts</h2>
          <table className="keys"><tbody>
            {[["Double-click text", "Edit in place"], ["Ctrl/⌘ + Z", "Undo"], ["Ctrl/⌘ + Shift + Z", "Redo"], ["Ctrl/⌘ + C / V", "Copy / paste section"], ["Ctrl/⌘ + D", "Duplicate section"], ["Delete", "Remove section"], ["Right-click", "Section menu"], ["Esc", "Deselect / close"], ["?", "This sheet"]].map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>)}
          </tbody></table><button onClick={() => setHelp(false)}>Close</button></div></div>
      )}
      {versions && (
        <div className="modal" onClick={() => setVersions(null)}><div className="card narrow" onClick={(e) => e.stopPropagation()}>
          <h2>Version history</h2>
          <button onClick={async () => { const label = prompt("Label (optional)") ?? undefined; await api.post(`/api/themes/${themeId}/versions`, { label }); await openVersions(); }}>Save a version now</button>
          <ul className="list">{versions.map((v) => <li key={v.id}><span>{v.label || v.kind}</span><span className="muted">{new Date(v.created).toLocaleString()}</span>
            <button onClick={async () => { if (confirm("Restore this version? Your current state stays in undo history.")) { try { setView(await api.post<ThemeView>(`/api/themes/${themeId}/versions/${v.id}/restore`)); setVersions(null); } catch (e) { toast.err(e); } } }}>Restore</button></li>)}
            {!versions.length && <li className="muted">No saved versions yet. One is saved on every deploy.</li>}</ul>
          <button onClick={() => setVersions(null)}>Close</button></div></div>
      )}
      {deploy.open && (
        <div className="modal" onClick={() => setDeploy((d) => ({ ...d, open: false }))}>
          <div className="card narrow deploy" onClick={(e) => e.stopPropagation()}>
            <h2>Deploy to Ghost</h2>
            <label>Site<select value={deploy.siteId} onChange={(e) => setDeploy((d) => ({ ...d, siteId: e.target.value }))}><option value="">—</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.ghostUrl})</option>)}</select></label>
            <label className="check"><input type="checkbox" checked={deploy.activate} onChange={(e) => setDeploy((d) => ({ ...d, activate: e.target.checked }))} /> Activate after upload (replaces the live theme)</label>
            {customs.length > 0 && <label className="check"><input type="checkbox" checked={!!deploy.createPages} onChange={(e) => setDeploy((d) => ({ ...d, createPages: e.target.checked }))} /> Create a published Ghost page for each custom template ({customs.map(([, m]) => m.name).join(", ")}). An existing page with the same address (like Ghost's sample About page) keeps its content and takes the template if it has none.</label>}
            <label className="check"><input type="checkbox" checked={!!deploy.applyRoutes} onChange={(e) => setDeploy((d) => ({ ...d, applyRoutes: e.target.checked }))} /> Also apply this theme's routes (adds /blog/). Replaces the site's routing settings; the old file is backed up.</label>
            {view.siteId && <AutoDeploy themeId={themeId} disabled={!canDeploy} />}
            {deploy.liveTheme !== undefined && <p className="error">“{deploy.liveTheme}” is the live theme on this site. Deploying will replace it.</p>}
            {/* only what went wrong is listed; progress is one line */}<ol className="steps">{deploy.steps.filter((s) => s.status === "failed").map((s) => <li key={s.name} className="failed">✗ {s.name}{s.note ? ` — ${s.note}` : ""}</li>)}</ol>
            {deploy.error && !deploy.steps.some((s) => s.status === "failed" && s.note === deploy.error) && <p className="error">{deploy.error}</p>}
            {deploy.done && <p className="okmsg">{deploy.warn ? "Deployed, with warnings above (the theme is live; optional steps failed)." : "Deployed."}</p>}
            {deploy.running && <p className="muted small">Deploying{deploy.steps.find((s) => s.status === "running") ? ` (${deploy.steps.find((s) => s.status === "running")!.name})` : ""}… Running in the background — you can close this and keep editing.</p>}
            <div className="row"><button className="primary" disabled={deploy.running || !deploy.siteId} onClick={() => runDeploy(deploy.liveTheme !== undefined)}>{deploy.running ? "Deploying…" : deploy.liveTheme !== undefined ? "Replace and deploy" : "Deploy"}</button>
              <button onClick={() => setDeploy((d) => ({ ...d, open: false }))}>Close</button></div>
          </div>
        </div>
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
          <button disabled={i === 0} title="Move up" onClick={() => swap(i, i - 1)}>↑</button>
          <button disabled={i === items.length - 1} title="Move down" onClick={() => swap(i, i + 1)}>↓</button>
          <button disabled={items.length <= (f.item!.min ?? 0)} title="Remove" onClick={() => onItems(f.key, items.filter((_, k) => k !== i))}>✕</button></span></li>))}
    </ul></li>);
}

function ArrayEditor({ f, value, label, onCommit, siteId }: { f: FieldInfo; value: unknown; label: string; onCommit: (v: unknown[]) => void; siteId?: string | null }) {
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
            <button disabled={i === 0} title="Move up" onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; structural(n); }}>↑</button>
            <button disabled={i === items.length - 1} title="Move down" onClick={() => { const n = [...items]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; structural(n); }}>↓</button>
            <button title="Copy this item (paste it into another list, section or theme)" onClick={() => { saveItemClip({ keys: Object.keys(it.blank), item: Object.fromEntries(Object.keys(it.blank).map((k) => [k, x[k]])) }); bump((n) => n + 1); }}>⎘</button>
            <button disabled={!canAdd} title="Duplicate" onClick={() => { const n = [...items]; n.splice(i + 1, 0, structuredClone(x)); structural(n); }}>⧉</button>
            <button disabled={!canRemove} title="Remove" onClick={() => structural(items.filter((_, k) => k !== i))}>✕</button></span></summary>
          {it.fields.map((sf) => <ItemField key={sf.key} f={sf} value={x[sf.key]} siteId={siteId} item={x} hasAlt={it.fields.some((q) => q.key === "alt")} onChange={(v) => edit(i, sf.key, v)} onBlur={() => onCommit(items)} onNow={(v) => structural(items.map((y, k) => (k === i ? { ...y, [sf.key]: v } : y)))} onNowMany={(patch) => structural(items.map((y, k) => (k === i ? { ...y, ...patch } : y)))} />)}
        </details>))}
      <button disabled={!canAdd} onClick={() => structural([...items, structuredClone(it.blank)])}>+ Add item</button>
      {(() => { const ic = loadItemClip(); return ic && sameKeys(ic.keys, Object.keys(it.blank)) ? <button disabled={!canAdd} title="Paste the copied item at the end of this list" onClick={() => structural([...items, structuredClone({ ...it.blank, ...ic.item })])}>Paste item</button> : null; })()}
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

const svg16 = (d: React.ReactNode) => <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const GLYPH = {
  left: svg16(<path d="M2 3h12M2 6.5h8M2 10h12M2 13.5h8" />), center: svg16(<path d="M2 3h12M4 6.5h8M2 10h12M4 13.5h8" />), right: svg16(<path d="M2 3h12M6 6.5h8M2 10h12M6 13.5h8" />),
  vtop: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><path d="M5 5h6" strokeWidth="2.2" /></>), vmid: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><path d="M5 8h6" strokeWidth="2.2" /></>), vbot: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><path d="M5 11h6" strokeWidth="2.2" /></>),
  imgTop: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><rect x="3.5" y="3.5" width="9" height="4.5" fill="currentColor" stroke="none" opacity=".45" /><path d="M4 11h8" /></>), imgLeft: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><rect x="3.5" y="3.5" width="4.5" height="9" fill="currentColor" stroke="none" opacity=".45" /><path d="M10 6h2.5M10 9h2.5" /></>),
  imgRight: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><rect x="8" y="3.5" width="4.5" height="9" fill="currentColor" stroke="none" opacity=".45" /><path d="M3.8 6h2.5M3.8 9h2.5" /></>), cover: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" fill="currentColor" opacity=".3" /><path d="M5 10h6M5 12.2h4" /></>),
  wNarrow: svg16(<><path d="M1.5 3v10M14.5 3v10" /><rect x="5.5" y="5" width="5" height="6" rx="1" /></>), wNormal: svg16(<><path d="M1.5 3v10M14.5 3v10" /><rect x="4" y="5" width="8" height="6" rx="1" /></>), wWide: svg16(<><path d="M1.5 3v10M14.5 3v10" /><rect x="2.8" y="5" width="10.4" height="6" rx="1" /></>), wFull: svg16(<><path d="M1.5 3v10M14.5 3v10" /><rect x="1.5" y="5" width="13" height="6" /></>),
  contained: svg16(<><rect x="1.5" y="2.5" width="13" height="11" rx="1" opacity=".5" /><rect x="4" y="5" width="8" height="6" rx="1.5" fill="currentColor" opacity=".4" /></>),
};
/** Icons for the left panel: pages, section kinds and row actions. */
const LI = {
  home: svg16(<path d="M2.5 7.5 8 3l5.5 4.5v6h-11zM6.5 13.5v-4h3v4" />), posts: svg16(<path d="M3 3h10M3 6.5h10M3 10h6M3 13h4" />),
  post: svg16(<><rect x="3" y="2" width="10" height="12" rx="1.5" /><path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3" /></>), page: svg16(<path d="M4 2h5l3 3v9H4zM9 2v3h3" />),
  tag: svg16(<><path d="M2.5 8.5 8 3h5v5l-5.5 5.5z" /><circle cx="10.5" cy="5.5" r=".8" /></>), author: svg16(<><circle cx="8" cy="5.5" r="2.5" /><path d="M3 13.5c.5-3 2.5-4 5-4s4.5 1 5 4" /></>),
  error: svg16(<><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.5M8 11h.01" /></>), tpl: svg16(<><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" /><path d="M2.5 6h11M6 6v7.5" /></>),
  header: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M2.5 6h11" /></>), footer: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M2.5 10h11" /></>),
  section: svg16(<><rect x="2.5" y="3.5" width="11" height="9" rx="1.5" /><path d="M5 7h6M5 9.5h4" /></>), media: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><circle cx="6" cy="6.5" r="1" /><path d="m3 12 3.5-3 2.5 2 2-1.5 2.5 2.5" /></>),
  grid: svg16(<><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" /><rect x="9" y="2.5" width="4.5" height="4.5" rx="1" /><rect x="2.5" y="9" width="4.5" height="4.5" rx="1" /><rect x="9" y="9" width="4.5" height="4.5" rx="1" /></>),
  price: svg16(<path d="M8 2.5v11M10.5 5H7a1.8 1.8 0 0 0 0 3.5h2A1.8 1.8 0 0 1 9 12H5.5" />), event: svg16(<><rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><path d="M2.5 7h11M5.5 2v3M10.5 2v3" /></>),
  spark: svg16(<path d="M8 2l1.4 3.6L13 7l-3.6 1.4L8 12l-1.4-3.6L3 7l3.6-1.4zM12.5 11.5l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" />),
  form: svg16(<><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" /><path d="M5 6h6M5 8.5h6" /><rect x="5" y="10.3" width="3.5" height="1.6" rx=".6" /></>), words: svg16(<path d="M2 12.5 5.5 3.5l3.5 9M3.3 9.5h4.4M10 8.5c.5-.7 1.3-1 2.2-1 1.2 0 1.8.7 1.8 1.7v3.3M14 10.8c-2.3 0-3.5.5-3.5 1.4 0 .8.7 1.2 1.6 1.2 1.2 0 1.9-.8 1.9-2.6" />),
  menu: svg16(<><path d="M2.5 4h11M2.5 8h7M2.5 12h11" /><path d="m11 6.5 2.5 1.5L11 9.5z" /></>), gear: svg16(<><circle cx="8" cy="8" r="2" /><path d="M8 1.8v1.9M8 12.3v1.9M1.8 8h1.9M12.3 8h1.9M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M12.4 3.6l-1.3 1.3M4.9 11.1l-1.3 1.3" /></>),
  panelL: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M6 3v10" /></>), panelR: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M10 3v10" /></>),
  clock: svg16(<><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.2l2 1.3" /></>), check: svg16(<><circle cx="8" cy="8" r="5.5" /><path d="m5.5 8.2 1.8 1.8 3.4-3.6" /></>),
  phone: svg16(<><rect x="4.5" y="1.8" width="7" height="12.4" rx="1.6" /><path d="M7 12h2" /></>), dl: svg16(<path d="M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 13h10" />), help: svg16(<><circle cx="8" cy="8" r="5.5" /><path d="M6.4 6.3a1.7 1.7 0 1 1 2.5 1.5c-.6.4-.9.8-.9 1.4M8 11.2h.01" /></>),
  up: svg16(<path d="M8 13V3M4 7l4-4 4 4" />), down: svg16(<path d="M8 3v10M4 9l4 4 4-4" />), dup: svg16(<><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" /></>),
  del: svg16(<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />), plus: svg16(<path d="M8 3v10M3 8h10" />),
  palette: svg16(<path d="M8 2.5a5.5 5.5 0 1 0 0 11c1 0 1.2-.8.7-1.5-.5-.8 0-1.8 1-1.8h1.8A2.5 2.5 0 0 0 14 7.7 5.5 5.5 0 0 0 8 2.5z" />),
};
const T = (icon: React.ReactNode, label: string) => <>{icon}<span className="lbl">{label}</span></>;
const CAT_ICON: Record<string, React.ReactNode> = { Media: LI.media, Features: LI.grid, Blog: LI.posts, Post: LI.post, Pricing: LI.price, Commerce: LI.price, Events: LI.event, Portfolio: LI.media };
const PAGE_ICON: Record<string, React.ReactNode> = { home: LI.home, posts: LI.posts, post: LI.post, page: LI.page, tag: LI.tag, author: LI.author, error: LI.error };
const SIZE_TXT: Record<string, string> = { small: "S", normal: "M", medium: "M", large: "L", full: "F", auto: "A", xl: "XL", compact: "S", relaxed: "L", roomy: "L" };
/** A picture for one option of a setting, where there is a common one (alignment, picture position, width…). */
function optGlyph(key: string, opt: string | number): React.ReactNode | undefined {
  const o = String(opt); const k = key;
  if (/^(align|textAlign|menuAlign|contentAlign)$/.test(k)) return o === "left" || o === "start" ? GLYPH.left : o === "center" ? GLYPH.center : o === "right" || o === "end" ? GLYPH.right : undefined;
  if (/^(valign|colAlign)$/.test(k)) return o === "top" ? GLYPH.vtop : o === "middle" || o === "center" ? GLYPH.vmid : o === "bottom" ? GLYPH.vbot : undefined;
  if (/^(imageSide|cardImage|layout|imagePosition)$/.test(k)) return o === "left" || o === "image-left" ? GLYPH.imgLeft : o === "right" || o === "image-right" ? GLYPH.imgRight : o === "top" || o === "stacked" || o === "image-top" ? GLYPH.imgTop : o === "cover" || o === "background" ? GLYPH.cover : undefined;
  if (k === "width" || k === "contentWidth") return o === "narrow" ? GLYPH.wNarrow : o === "normal" || o === "contained" ? GLYPH.wNormal : o === "wide" ? GLYPH.wWide : o === "full" ? GLYPH.wFull : undefined;
  if (k === "frame") return o === "full" ? GLYPH.wFull : o === "contained" ? GLYPH.contained : undefined;
  if (/^titleLevel$|^eyebrowLevel$/.test(k)) return <span className="seg-t">H{o}</span>;
  return undefined;
}
/** Should this enum be a row of buttons (icons or short words) instead of a drop-down? */
function segmented(f: FieldInfo): boolean {
  const opts = f.options ?? []; if (opts.length < 2 || opts.length > 5) return false;
  if (opts.every((o) => optGlyph(f.key, o) !== undefined)) return true;
  if (opts.every((o) => String(o) in SIZE_TXT)) return true;
  return opts.length <= 4 && opts.every((o) => String(o).length <= 8) && !/Icon$/.test(f.key);
}
function Seg({ label, value, f, onPick }: { label: string; value: unknown; f: FieldInfo; onPick: (v: string | number) => void }) {
  return (
    <div className="seg-f"><span className="seg-l" id={`seg-${f.key}`}>{label}</span>
      <div className="seg" role="radiogroup" aria-labelledby={`seg-${f.key}`}>
        {f.options!.map((o) => { const g = optGlyph(f.key, o); const on = String(o) === String(value);
          return <button key={String(o)} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} title={String(o)} aria-label={`${label}: ${o}`} onClick={() => onPick(o)}>{g ?? <span className="seg-t">{f.options!.every((x) => String(x) in SIZE_TXT) ? SIZE_TXT[String(o)] : String(o)}</span>}</button>; })}
      </div>
    </div>);
}
const TAB_ICON: Record<string, React.ReactNode> = {
  Content: svg16(<path d="M2.5 13.5l.7-3L11 2.7a1.4 1.4 0 012 2L5.5 12.5l-3 1zM9.5 4.2l2.3 2.3" />), Style: svg16(<><circle cx="8" cy="8" r="6" /><path d="M8 2v12" /><path d="M8 5h3M8 8h4M8 11h3" opacity=".6" /></>),
  Layout: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><path d="M2 6h12M7 6v8" /></>), Motion: svg16(<path d="M8 1.8l1.3 3.6 3.6 1.3-3.6 1.3L8 11.6 6.7 8 3.1 6.7l3.6-1.3zM12.5 11l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" />),
  Advanced: svg16(<><circle cx="8" cy="8" r="2.2" /><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4" /></>),
};
/** Fields that need the full width of the panel; the rest sit two to a row. */
const wideField = (f: FieldInfo, value: unknown): boolean => {
  if (f.kind === "json" || f.kind === "lines" || f.item || IMAGE_KEYS.has(f.key)) return true;
  if (f.kind === "string") return /^(title|subtitle|text|description|body|caption|lead|message|name|bio|quote|summary|label)$/i.test(f.key) || String(value ?? "").length > 26 || /(Text|Title|Description|Caption)$/.test(f.key);
  if (f.kind === "enum") { if (/Icon$/.test(f.key)) return false; if (segmented(f)) return (f.options?.length ?? 0) > 3 && !(f.options ?? []).every((o) => optGlyph(f.key, o) !== undefined || String(o) in SIZE_TXT) && (f.options ?? []).some((o) => String(o).length > 5); return (f.options ?? []).some((o) => String(o).length > 14); }
  return false;
};

function SettingsPanel({ section, meta, onChange, onSave, onCopyStyle, onPasteStyle, crumb, siteId }: { siteId: string | null; section: Section; meta?: SectionMeta; crumb: string; onSave?: () => void; onCopyStyle?: () => void; onPasteStyle?: () => void; onChange: (s: Record<string, unknown>) => Promise<boolean> | void }) {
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
  const bgShown = (k: string) => !colShown(k) ? false : k === "bgColor" ? bg === "color" : k === "bgFrom" || k === "bgTo" || k === "bgAngle" ? bg === "gradient-custom" : k === "bgImage" ? bg === "image" : k === "bgVideo" ? bg === "video" : k === "bgPoster" ? bg === "video" : k === "bgOverlay" || k === "bgPosition" ? bg === "image" || bg === "video" || bg === "cover" : true; const layoutKeys = new Set(["align", "layout", "spaceAbove", "sideCount", "sideStyle", "leadShape", "thumbSize", "imageSide", "cardImage", "columns", "imageShape", "coverHeight", "frame", "overlap", "colAlign", "ratio", "gap", "reverseOnPhone", "divider", "width", "contentWidth", "height", "spaceAbove", "spaceBelow", "phoneColumns", "titleLevel", "eyebrowLevel", "minHeight", "valign", "phoneSpaceAbove", "phoneSpaceBelow", "phoneText", "listWidth", "groupBy"]);
  const HEADER_TAB: Record<string, string> = { logoHeight: "Style", bg: "Style", border: "Style", shape: "Style", lightText: "Style", menuStyle: "Style", menuSize: "Style", menuUppercase: "Style", submenuStyle: "Style", submenuIndicator: "Style", submenuMotion: "Style", submenuWidth: "Style", layout: "Layout", height: "Layout", width: "Layout", frame: "Layout", menuAlign: "Layout", sticky: "Layout", overlay: "Layout" };
  for (const f of meta.fields.filter((x) => bgShown(x.key))) if (section.type === "header") groups[HEADER_TAB[f.key] ?? "Content"].push(f); else (f.key === "anchor" || f.key === "hideOn" ? groups.Advanced : f.key === "reveal" ? groups.Motion : layoutKeys.has(f.key) ? groups.Layout : styleKeys.has(f.key) ? groups.Style : groups.Content).push(f);
  return (
    <div className="panel">
      <h2>{meta.label}</h2><span className="crumb muted small">{crumb}</span>
      <div className="row wrap">
        {onSave && <button onClick={onSave}>★ Save to Wardrobe</button>}
        {onCopyStyle && <button onClick={onCopyStyle} title="Copy width, background, spacing, motion, visibility">Copy style</button>}
        {onPasteStyle && <button onClick={onPasteStyle}>Paste style</button>}
      </div>
      {err && <p className="error">{err}</p>}
      {(() => { const have = Object.entries(groups).filter(([, f]) => f.length); const cur = have.find(([g]) => g === tab) ?? have[0]; if (!cur) return null; return <>
        {have.length > 1 && <div className="ptabs" role="tablist" aria-label="Setting groups">{have.map(([g, f]) => <button key={g} type="button" role="tab" aria-selected={g === cur[0]} className={g === cur[0] ? "on" : ""} title={`${g} (${f.length})`} onClick={() => pickTab(g)}>{TAB_ICON[g]}<span>{g}</span></button>)}</div>}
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
function FontSelect({ label, role, value, uploads, onPick }: { label: string; role: "heading" | "body"; value: string; uploads: { family: string }[]; onPick: (v: string) => void }) {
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
    <p className="small muted fontprev" style={{ fontFamily: value, margin: ".1rem 0 .4rem" }}>The quick brown fox jumps over the lazy dog</p>
  </div>;
}

function FontUploads({ design, onChange }: { design: Record<string, any>; onChange: (p: Record<string, unknown>) => void }) {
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
      <button className="link" onClick={() => onChange({ fontHeading: stack(f.family) })}>Use for headings</button>
      <button className="link" onClick={() => onChange({ fontBody: stack(f.family) })}>Use for body</button>
      <button className="link" aria-label={`Remove ${f.family}`} onClick={() => onChange({ fonts: fonts.filter((_, j) => j !== i) })}>Remove</button>
    </div>)}
    {fonts.length < 8 && <label className="filebtn">Upload font (woff2, woff, ttf, otf)<input type="file" accept=".woff2,.woff,.ttf,.otf" hidden onChange={(e) => { add(e.target.files?.[0]); e.target.value = ""; }} /></label>}
    {err && <p className="err" role="alert">{err}</p>}
  </div>;
}
function AltText({ themeId, onRefresh }: { themeId: string; onRefresh: () => Promise<void> }) {
  const [c, setC] = useState<{ missing: number; describable: number } | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const load = () => api.get<{ missing: number; describable: number }>(`/api/themes/${themeId}/alt-text`).then(setC).catch(() => setC(null));
  useEffect(() => { void load(); }, [themeId]);
  const write = async () => { setBusy(true); setMsg(""); try { const r = await api.post<{ written: number; failed: number; remaining: number }>(`/api/themes/${themeId}/alt-text`); await onRefresh(); await load(); setMsg(r.written ? `Wrote ${r.written} description${r.written === 1 ? "" : "s"}. Undo (Ctrl/⌘ Z) reverts them all.` : "Nothing was written."); } catch (e) { setMsg((e as Error).message); } setBusy(false); };
  if (!c) return null;
  return <div className="alttext"><p className="small"><b>{c.missing}</b> image{c.missing === 1 ? "" : "s"} without a description{c.missing > c.describable ? ` (${c.describable} can be written; images from other websites can't)` : ""}.</p>
    {c.describable > 0 && <button disabled={busy} onClick={write}>{busy ? "Writing…" : `Write ${c.describable} with AI`}</button>}{msg && <p className="small" role="status">{msg}</p>}</div>;
}
/** The Google Calendar every events list can share (Design → Events calendar). */
function CalendarSetting({ value, onChange }: { value: { google: string; limit: number }; onChange: (c: { google: string; limit: number }) => void }) {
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
      <div className="row"><button disabled={busy || !g.trim()} onClick={async () => { save(); await check(); }}>{busy ? "Checking…" : "Check calendar"}</button></div>
      {msg && <p className={msg.ok ? "hint" : "error"} role="status">{msg.text}</p>}
      <p className="hint">Every section that lists events (Event list, Month calendar and the posts + sidebar events lists) adds this calendar's events to the ones you type in, each time the theme is built or deployed. A section can switch it off, or use a different calendar of its own. The calendar must be public: in Google Calendar, <i>Settings → Integrate calendar</i> has its ID and its “Public address in iCal format”.</p>
    </div>
  );
}

function DesignPanel({ design, onChange, themeId, onRefresh }: { design: Record<string, any>; onChange: (p: Record<string, unknown>) => void; themeId: string; onRefresh: () => Promise<void> }) {
  const color = (k: string, label: string) => <label className="color">{label}<input type="color" value={design[k]} onChange={(e) => onChange({ [k]: e.target.value })} /></label>;
  const sel = (k: string, opts: string[]) => <select value={design[k]} onChange={(e) => onChange({ [k]: e.target.value })}>{opts.map((o) => <option key={o}>{o}</option>)}</select>;
  const seg = (k: string, label: string, opts: string[]) => <Seg label={label} value={design[k]} f={{ key: k, kind: "enum", options: opts } as any} onPick={(v) => onChange({ [k]: v })} />;
  const btn = (patch: Record<string, unknown>) => onChange({ button: { ...design.button, ...patch } });
  const [css, setCss] = useState<string>(design.customCss);
  return (
    <div className="panel">
      <h2>Design system</h2>
      <details open><summary>Colors</summary><div className="fgrid">{color("brand", "Brand")}{color("bg", "Background")}{color("text", "Text")}{color("muted", "Muted")}{color("surface", "Surface")}</div>
        {(() => { const w = contrastWarnings(design as any); return w.length ? <div className="contrast-warn" role="status"><b>Hard to read for some visitors</b><ul>{w.map((x) => <li key={x.id}>{x.message}</li>)}</ul><p className="hint">Darken the text or muted colour, or lighten the background. 4.5:1 is the WCAG AA minimum for normal text.</p></div> : null; })()}</details>
      <details open><summary>Shape & spacing</summary>
        <label>Corner radius ({design.radius}px)<input type="range" min={0} max={32} value={design.radius} onChange={(e) => onChange({ radius: Number(e.target.value) })} /></label>
        {seg("spacing", "Spacing", ["compact", "normal", "relaxed"])}{seg("shadow", "Shadow", ["none", "soft", "strong"])}{seg("cardImage", "Card image", ["top", "left", "right", "cover"])}{seg("titleAlign", "Title alignment", ["start", "center"])}</details>
      <details><summary>Fonts</summary>
        <FontSelect label="Heading" role="heading" value={design.fontHeading} uploads={design.fonts ?? []} onPick={(v) => onChange({ fontHeading: v })} />
        <FontSelect label="Body" role="body" value={design.fontBody} uploads={design.fonts ?? []} onPick={(v) => onChange({ fontBody: v })} />
        <FontUploads design={design} onChange={onChange} />
        <p className="hint">Ghost fonts are saved to the site's Typography settings when you deploy, and Ghost loads them for visitors (the editor preview shows a similar fallback). System fonts need nothing. A font chosen in Ghost Admin (Design → Typography) overrides these.</p></details>
      <details><summary>Events calendar</summary>
        <CalendarSetting value={design.calendar ?? { google: "", limit: 10 }} onChange={(c) => onChange({ calendar: c })} />
      </details>
      <details><summary>SEO</summary>
        <AltText themeId={themeId} onRefresh={onRefresh} />
        <label className="check"><input type="checkbox" checked={design.seo?.breadcrumbs ?? true} onChange={(e) => onChange({ seo: { ...design.seo, breadcrumbs: e.target.checked } })} /> Breadcrumb data on posts, pages and tag pages</label>
        <label className="check"><input type="checkbox" checked={design.seo?.faqSchema ?? true} onChange={(e) => onChange({ seo: { ...design.seo, faqSchema: e.target.checked } })} /> FAQ data from FAQ sections</label>
        <label className="check"><input type="checkbox" checked={!!design.seo?.llms} onChange={(e) => onChange({ seo: { ...design.seo, llms: e.target.checked } })} /> Serve /llms.txt (a plain-text map of your pages and posts for AI search)</label>
        {design.seo?.llms && <p className="hint">Needs the routes file: tick “Also apply this theme’s routes” when you deploy.</p>}
        <label>robots.txt<textarea key={design.seo?.robots ?? ""} rows={6} spellCheck={false} placeholder="Leave empty to keep Ghost's own robots.txt" defaultValue={design.seo?.robots ?? ""} onBlur={(e) => e.target.value !== (design.seo?.robots ?? "") && onChange({ seo: { ...design.seo, robots: e.target.value } })} /></label>
        <button className="link" onClick={() => onChange({ seo: { ...design.seo, robots: "User-agent: *\nSitemap: %SITE_URL%/sitemap.xml\nDisallow: /ghost/\nDisallow: /email/\nDisallow: /r/" } })}>Insert Ghost's usual rules</button>
        <p className="hint">A robots.txt here replaces Ghost's own. <code>%SITE_URL%</code> becomes your site's address when the theme is built.</p></details>
      <details><summary>Site icons</summary>
        <p className="hint">Ghost already makes the favicon and Apple touch icon from your publication icon (upload at least 512×512 in <i>Ghost settings</i>) and the theme sets the browser colour from the brand.</p>
        <label className="check"><input type="checkbox" checked={!!design.icons?.webManifest} onChange={(e) => onChange({ icons: { ...design.icons, webManifest: e.target.checked } })} /> Web app manifest (/site.webmanifest: name, colours and icon)</label>
        {design.icons?.webManifest && <p className="hint">Needs the routes file: tick “Also apply this theme’s routes” when you deploy.</p>}
        <label className="check"><input type="checkbox" checked={design.icons?.svg === "monogram"} onChange={(e) => onChange({ icons: { ...design.icons, svg: e.target.checked ? "monogram" : "off" } })} /> SVG icon: letters on the brand colour (replaces your publication icon in browsers that prefer SVG)</label>
        {design.icons?.svg === "monogram" && <label>Letters (1–2, blank = first letter of the theme name)<input maxLength={2} defaultValue={design.icons?.letter ?? ""} onBlur={(e) => onChange({ icons: { ...design.icons, letter: e.target.value.replace(/[<>&"'\\]/g, "") } })} /></label>}</details>
      <details><summary>Cookie consent</summary>
        <label className="check"><input type="checkbox" checked={!!design.consent?.enabled} onChange={(e) => onChange({ consent: { ...design.consent, enabled: e.target.checked } })} /> Ask visitors before analytics or ad cookies (Google Consent Mode v2)</label>
        {design.consent?.enabled && <>
          <label>Message<textarea rows={3} defaultValue={design.consent.text} onBlur={(e) => onChange({ consent: { ...design.consent, text: e.target.value } })} /></label>
          <label>Accept button<input defaultValue={design.consent.accept} onBlur={(e) => onChange({ consent: { ...design.consent, accept: e.target.value } })} /></label>
          <label>Reject button<input defaultValue={design.consent.reject} onBlur={(e) => onChange({ consent: { ...design.consent, reject: e.target.value } })} /></label>
          <label>Reopen link<input defaultValue={design.consent.settingsLabel} onBlur={(e) => onChange({ consent: { ...design.consent, settingsLabel: e.target.value } })} /></label>
          <label>Privacy link text<input defaultValue={design.consent.policyLabel} onBlur={(e) => onChange({ consent: { ...design.consent, policyLabel: e.target.value } })} /></label>
          <label>Privacy link address<input defaultValue={design.consent.policyUrl} placeholder="/privacy/" onBlur={(e) => onChange({ consent: { ...design.consent, policyUrl: e.target.value } })} /></label></>}
        <p className="hint">Everything starts denied until the visitor accepts. Google tags honour this automatically. For other scripts in Code injection, write <code>{'<script type="text/plain" data-gb-consent="analytics">'}</code> and it runs only after Accept. This is a tool, not legal advice: check what your region requires.</p></details>
      <details><summary>Buttons</summary>
        <label>Size<select value={design.button.size} onChange={(e) => btn({ size: e.target.value })}>{["sm", "md", "lg"].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label>Hover<select value={design.button.hover} onChange={(e) => btn({ hover: e.target.value })}>{["none", "lift", "zoom", "invert"].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label>Corners<select value={design.button.corners ?? "theme"} onChange={(e) => btn({ corners: e.target.value })}>{["theme", "square", "pill"].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={!!design.button.arrow} onChange={(e) => btn({ arrow: e.target.checked })} /> Arrow after label</label>
        <label className="check"><input type="checkbox" checked={design.button.uppercase} onChange={(e) => btn({ uppercase: e.target.checked })} /> Uppercase</label></details>
      <details><summary>Dark mode & direction</summary>
        {seg("darkMode", "Dark mode", ["off", "auto", "toggle"])}
        <label className="check"><input type="checkbox" checked={design.rtl} onChange={(e) => onChange({ rtl: e.target.checked })} /> Right-to-left</label></details>
      <details><summary>Images</summary><label className="check"><input type="checkbox" checked={design.showCredits !== false} onChange={(e) => onChange({ showCredits: e.target.checked })} /> Show photo credits (photographer / source)</label><p className="muted small">Credits are saved with each library image and shown under the picture. Photo providers ask for them.</p></details>
      <details><summary>Custom CSS</summary><textarea rows={8} value={css} onChange={(e) => setCss(e.target.value)} onBlur={() => onChange({ customCss: css })} /></details>
    </div>
  );
}

const LINK_FIELD = (key: string): FieldInfo => ({ key, kind: "json", value: [], item: { fields: [{ key: "label", kind: "string", value: "" }, { key: "url", kind: "string", value: "" }, { key: "dropdown", kind: "boolean", value: false }], blank: { label: "", url: "", dropdown: false }, max: 30 } });
const REDIRECT_FIELD: FieldInfo = { key: "redirects", kind: "json", value: [], item: { fields: [{ key: "from", kind: "string", value: "" }, { key: "to", kind: "string", value: "" }, { key: "permanent", kind: "boolean", value: true }], blank: { from: "/", to: "/", permanent: true }, max: 500 } };

function SiteModal({ theme, siteId, onClose, onSave }: { theme: ThemeView["theme"]; siteId: string | null; onClose: () => void; onSave: (cmds: unknown[]) => Promise<void> }) {
  const [managed, setManaged] = useState(!!(theme as any).menu);
  const [nav, setNav] = useState<any[]>((theme as any).menu?.navigation ?? []);
  const [sec, setSec] = useState<any[]>((theme as any).menu?.secondary ?? []); const [marker, setMarker] = useState<string>((theme as any).menu?.marker ?? "-");
  const [reds, setReds] = useState<any[]>((theme as any).redirects ?? []);
  const [gen, setGen] = useState(0); const [err, setErr] = useState("");
  const load = async () => { try { const m = await api.get<{ navigation: any[]; secondary: any[]; marker?: string }>(`/api/sites/${siteId}/menu`); setNav(m.navigation); setSec(m.secondary); if (m.marker) setMarker(m.marker); setManaged(true); setGen((g) => g + 1); } catch (e) { setErr((e as Error).message); } };
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()}>
      <h2>Menu &amp; redirects</h2>
      <p className="muted small">Saved with the theme and pushed to Ghost when you deploy.</p>
      <h3>Navigation</h3>
      <label className="check"><input type="checkbox" checked={managed} onChange={(e) => setManaged(e.target.checked)} /> Manage the Ghost menu from this theme</label>
      {managed && <>
        {siteId && <button onClick={load}>Load current menu from Ghost</button>}
        <ArrayEditor key={"n" + gen} f={LINK_FIELD("navigation")} value={nav} label="Menu links" onCommit={(v) => setNav(v as any[])} />
        <ArrayEditor key={"s" + gen} f={LINK_FIELD("secondary")} value={sec} label="Footer links" onCommit={(v) => setSec(v as any[])} />
        <label>Dropdown prefix in Ghost<select value={marker} onChange={(e) => setMarker(e.target.value)} aria-label="Dropdown prefix"><option value="-">- Name</option><option value={">"}>&gt; Name</option><option value="|">| Name</option></select></label>
        <p className="muted small">A link typed without https:// gets it added. A link marked <b>dropdown</b> opens under the link above it (one level). It is saved to Ghost with the prefix chosen here; the theme understands <code>&gt;</code>, <code>|</code> and <code>-</code> whichever you or your team type in Ghost Admin.</p></>}
      <h3>Redirects</h3>
      <ArrayEditor f={REDIRECT_FIELD} value={reds} label="Redirects" onCommit={(v) => setReds(v as any[])} />
      <p className="muted small">Paths like /old-page/ → /new-page/. Skipped on deploy when empty.</p>
      {err && <p className="error">{err}</p>}
      <div className="row"><button className="primary" onClick={async () => {
        setErr(""); try { await onSave([managed ? { op: "setMenu", navigation: nav, secondary: sec, marker } : { op: "clearMenu" }, { op: "setRedirects", redirects: reds }]); } catch (e) { setErr((e as Error).message); }
      }}>Save</button><button onClick={onClose}>Cancel</button></div>
    </div></div>
  );
}

const GS_FIELDS: { key: string; label: string; kind?: "color" | "code" }[] = [
  { key: "title", label: "Site title" }, { key: "description", label: "Description" }, { key: "accent_color", label: "Accent colour", kind: "color" },
  { key: "twitter", label: "X / Twitter handle" }, { key: "facebook", label: "Facebook page name" },
  { key: "codeinjection_head", label: "Code injection — head", kind: "code" }, { key: "codeinjection_foot", label: "Code injection — footer", kind: "code" },
];
function GhostSettingsModal({ siteId, onClose, onDone }: { siteId: string; onClose: () => void; onDone: (m: string) => void }) {
  const [v, setV] = useState<Record<string, string> | null>(null); const [orig, setOrig] = useState<Record<string, string>>({}); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { api.get<Record<string, string>>(`/api/sites/${siteId}/ghost-settings`).then((r) => { setV(r); setOrig(r); }).catch((e) => setErr(e.message)); }, [siteId]);
  const changed = v ? Object.keys(v).filter((k) => v[k] !== orig[k]) : [];
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()}>
      <h2>Ghost settings</h2><p className="muted small">Saved straight to your Ghost site (not part of the theme).</p>
      {!v && !err && <p className="muted">Loading from Ghost…</p>}
      {v && GS_FIELDS.map((f) => <label key={f.key}>{f.label}
        {f.kind === "code" ? <textarea rows={4} spellCheck={false} value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
          : f.kind === "color" ? <input type="color" value={/^#[0-9a-f]{6}$/i.test(v[f.key]) ? v[f.key] : "#000000"} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
          : <input value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}</label>)}
      {v && <SampleContent siteId={siteId} onDone={onDone} />}
      {v && <GhostImages siteId={siteId} values={v} onChange={(k, url) => { setV({ ...v, [k]: url }); setOrig({ ...orig, [k]: url }); }} />}
      {err && <p className="error">{err}</p>}
      <div className="row"><button className="primary" disabled={!v || !changed.length || busy} onClick={async () => {
        setBusy(true); setErr("");
        try { await api.put(`/api/sites/${siteId}/ghost-settings`, Object.fromEntries(changed.map((k) => [k, v![k]]))); onDone(`Saved ${changed.length} setting(s) to Ghost`); onClose(); } catch (e) { setErr((e as Error).message); }
        setBusy(false);
      }}>{busy ? "Saving…" : `Save${changed.length ? ` (${changed.length})` : ""}`}</button><button onClick={onClose}>Cancel</button></div>
    </div></div>
  );
}

type Proposal = { id: string; patch: Record<string, any> };
type ChatTurn = { role: "user" | "assistant"; content: string; images?: string[]; steps?: { tool: string; ok: boolean; summary: string }[]; proposals?: Proposal[]; error?: boolean };
const FIELD_NAMES: Record<string, string> = { title: "Site title", description: "Description", accent_color: "Accent colour", twitter: "X handle", facebook: "Facebook page", announcement: "Announcement bar" };
const showVal = (k: string, v: any) => (k === "announcement" ? (v?.text ? `“${v.text}” (${(v.visibility ?? ["visitors"]).join(", ")}, ${v.background ?? "accent"})` : "turned off") : String(v) || "(empty)");
const IDEAS = ["Make the design warmer and friendlier", "Add an FAQ with five questions about a newsletter", "Rewrite the home page hero for a bakery", "Add a pricing section with three plans"];
function AssistantPanel({ themeId, onTheme, onClose }: { themeId: string; onTheme: (v: ThemeView) => void; onClose: () => void }) {
  const [turns, setTurns] = useState<ChatTurn[]>([]); const [text, setText] = useState(""); const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, busy]);
  const [pstate, setPstate] = useState<Record<string, { s: "applied" | "dismissed" | "error"; msg?: string }>>({});
  const decide = async (p: Proposal, what: "apply" | "dismiss") => {
    try { await api.post(`/api/themes/${themeId}/ai/proposals/${p.id}/${what}`); setPstate((x) => ({ ...x, [p.id]: { s: what === "apply" ? "applied" : "dismissed" } })); }
    catch (e) { setPstate((x) => ({ ...x, [p.id]: { s: "error", msg: (e as Error).message } })); }
  };
  const [pics, setPics] = useState<string[]>([]); const [picErr, setPicErr] = useState("");
  const addPics = (files: FileList | File[] | null) => {
    if (!files) return; setPicErr("");
    for (const f of [...files]) {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { setPicErr("Attach a PNG, JPEG, WebP or GIF picture."); continue; }
      if (f.size > 4 * 1024 * 1024) { setPicErr("A picture is too large (4 MB max)."); continue; }
      const r = new FileReader(); r.onload = () => setPics((p) => (p.length >= 3 ? (setPicErr("At most 3 pictures."), p) : [...p, String(r.result)])); r.readAsDataURL(f);
    }
  };
  const send = async (msg: string) => {
    const m = msg.trim(); if (!m || busy) return; const sending = pics;
    const next: ChatTurn[] = [...turns, { role: "user", content: m, images: sending }]; setTurns(next); setText(""); setPics([]); setBusy(true);
    try {
      const r = await api.post<ThemeView & { reply: string; steps: ChatTurn["steps"]; proposals?: Proposal[] }>(`/api/themes/${themeId}/ai/chat`, { messages: next.filter((t) => !t.error).slice(-20).map((t, i, a) => ({ role: t.role, content: t.content, ...(i === a.length - 1 && t.images?.length ? { images: t.images } : {}) })) });
      setTurns([...next, { role: "assistant", content: r.reply, steps: r.steps, proposals: r.proposals }]); onTheme(r);
    } catch (e) { setTurns([...next, { role: "assistant", content: (e as Error).message, error: true }]); }
    setBusy(false);
  };
  return (
    <aside className="assistant" aria-label="AI assistant">
      <header><b>✨ Assistant</b><button onClick={onClose} aria-label="Close assistant">✕</button></header>
      <div className="msgs" role="log" aria-live="polite">
        {!turns.length && <div className="muted small"><p>Describe a change and I'll edit this theme. Every change is one undo step (Ctrl+Z).</p>{IDEAS.map((i) => <button key={i} className="idea" onClick={() => send(i)}>{i}</button>)}</div>}
        {turns.map((t, i) => (
          <div key={i} className={"turn " + (t.role === "assistant" ? "bot" : t.role) + (t.error ? " err" : "")}>
            {t.images && t.images.length > 0 && <div className="chatpics">{t.images.map((u, k) => <img key={k} src={u} alt="Attached" />)}</div>}
            <p>{t.content}</p>
            {t.proposals?.map((p) => { const st = pstate[p.id]; return (
              <div key={p.id} className="proposal" role="group" aria-label="Suggested change to your live site">
                <b>Suggested change to your live site</b>
                <ul>{Object.entries(p.patch).map(([k, v]) => <li key={k}><span className="muted">{FIELD_NAMES[k] ?? k}:</span> {showVal(k, v)}</li>)}</ul>
                {!st && <div className="row"><button className="primary" onClick={() => void decide(p, "apply")}>Apply to site</button><button onClick={() => void decide(p, "dismiss")}>Dismiss</button></div>}
                {st?.s === "applied" && <p className="small">✓ Applied to your Ghost site.</p>}
                {st?.s === "dismissed" && <p className="small muted">Dismissed. Nothing was changed.</p>}
                {st?.s === "error" && <p className="err small" role="alert">{st.msg}</p>}
              </div>); })}
            {t.steps && t.steps.length > 0 && <details className="small muted"><summary>{t.steps.filter((x) => x.ok).length}/{t.steps.length} steps</summary><ul>{t.steps.map((x, k) => <li key={k}>{x.ok ? "✓" : "✗"} {x.tool}{x.ok ? "" : ` — ${x.summary}`}</li>)}</ul></details>}
          </div>))}
        {busy && <div className="turn bot muted">Working…</div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        {pics.length > 0 && <div className="chatpics pending">{pics.map((u, k) => <span key={k}><img src={u} alt={`Attachment ${k + 1}`} /><button type="button" aria-label={`Remove attachment ${k + 1}`} onClick={() => setPics(pics.filter((_, j) => j !== k))}>✕</button></span>)}</div>}
        {picErr && <p className="err small" role="alert">{picErr}</p>}
        <label className="attach" title="Attach a picture (a menu, price list or screenshot)">📎<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden disabled={busy || pics.length >= 3} onChange={(e) => { addPics(e.target.files); e.target.value = ""; }} /></label>
        <textarea rows={2} placeholder="What should I change? (you can paste a picture)" aria-label="Message" value={text} disabled={busy} onChange={(e) => setText(e.target.value)} onPaste={(e) => { const f = [...e.clipboardData.files].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); addPics(f); } }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
        <button className="primary" disabled={busy || !text.trim()}>Send</button>
      </form>
    </aside>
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
          {values[r.key] && <button disabled={!!busy} onClick={() => del(r)} className="danger">Remove</button>}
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
  const remove = async () => { if (!confirm("Remove all sample posts and their demo tags from the site? Your own posts are not touched.")) return; setBusy(true); setErr(""); try { const r = await api.del<{ removed: number }>(`/api/sites/${siteId}/sample-content`); onDone(`Removed ${r.removed} sample posts`); await load(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  return (
    <fieldset className="gimgs"><legend>Sample content</legend>
      <p className="muted small">Fill the site with demo posts to judge every page of your theme, then remove them in one click. Nobody is emailed.</p>
      <div className="row wrap"><span className="small">{count === null ? "Checking…" : count ? `${count} sample posts on the site` : "No sample posts"}</span>
        <button disabled={busy || count === null || count > 0} onClick={add}>Add sample posts</button><button className="danger" disabled={busy || !count} onClick={remove}>Remove sample posts</button></div>
      {err && <p className="error small" role="status">{err}</p>}
    </fieldset>
  );
}

type FormRow = { formId: string; sectionId: string; type: string; title: string; count: number };
type Sub = { id: string; data: Record<string, string>; position: number | null; memberStatus: string | null; created: number };
const MEMBER_LABEL: Record<string, string> = { created: "Added to Ghost", exists: "Already a member", failed: "Ghost failed", no_site: "No site linked", pending: "Pending" };
function FormsModal({ themeId, onClose }: { themeId: string; onClose: () => void }) {
  const [forms, setForms] = useState<FormRow[] | null>(null); const [cfg, setCfg] = useState<{ publicUrl: string | null } | null>(null);
  const [open, setOpen] = useState<string>(""); const [subs, setSubs] = useState<{ total: number; items: Sub[]; fields: { name: string; label: string }[] } | null>(null); const [err, setErr] = useState("");
  const load = async () => { try { setForms(await api.get(`/api/themes/${themeId}/forms`)); setCfg(await api.get("/api/config")); } catch (e) { setErr((e as Error).message); } };
  useEffect(() => { void load(); }, [themeId]);
  const show = async (id: string) => { setOpen(id); setSubs(null); try { setSubs(await api.get(`/api/forms/${id}/submissions?limit=200`)); } catch (e) { setErr((e as Error).message); } };
  const isWl = forms?.find((f) => f.formId === open)?.type === "waitlist";
  return (
    <div className="modal" onClick={onClose}><div className="card gallery" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Forms and signups">
      <h2>Forms &amp; signups</h2>
      {cfg && !cfg.publicUrl && <p className="warnbox" role="alert">Forms work in this preview, but on your deployed Ghost site they can only reach this editor if it has a public address. Set <code>VESTMENT_PUBLIC_URL</code> (for example <code>https://editor.example.com</code>) and deploy again.</p>}
      {err && <p className="error">{err}</p>}
      <p className="muted small">You can try a form right in the editor's preview. Those submissions are real and appear below; delete them before you launch.</p>
      {forms && !forms.length && <p className="muted">This theme has no forms yet. Add a <b>Form</b>, <b>Contact</b> or <b>Waitlist</b> section from the library.</p>}
      <ul className="list">{(forms ?? []).map((f) => (
        <li key={f.formId}><b>{f.title || f.type}</b><span className="muted">{f.type} · {f.count} {f.type === "waitlist" ? "signups" : "submissions"}</span>
          <button aria-pressed={open === f.formId} onClick={() => show(f.formId)}>View</button>
          <a className="btn" href={`/api/forms/${f.formId}/export.csv`} download>CSV</a></li>))}</ul>
      {open && subs && (
        <div className="subs"><p className="muted small">{subs.total} total{subs.total > subs.items.length ? ` (showing latest ${subs.items.length}; download the CSV for everything)` : ""}</p>
          <div className="tablewrap"><table className="gb-sub"><thead><tr><th>When</th>{isWl && <><th>#</th><th>Ghost</th></>}{subs.fields.map((f) => <th key={f.name}>{f.label}</th>)}<th /></tr></thead>
            <tbody>{subs.items.map((r) => (
              <tr key={r.id}><td>{new Date(r.created).toLocaleString()}</td>{isWl && <><td>{r.position}</td><td>{MEMBER_LABEL[r.memberStatus ?? ""] ?? r.memberStatus}</td></>}
                {subs.fields.map((f) => <td key={f.name}>{r.data[f.name]}</td>)}
                <td><button className="danger" aria-label="Delete entry" onClick={async () => { await api.del(`/api/forms/${open}/submissions/${r.id}`); await show(open); await load(); }}>✕</button></td></tr>))}
              {!subs.items.length && <tr><td colSpan={9} className="muted">Nothing yet.</td></tr>}</tbody></table></div>
          {subs.total > 0 && <button className="danger" onClick={async () => { if (confirm(`Delete all ${subs.total} entries? This cannot be undone.`)) { await api.del(`/api/forms/${open}/submissions`); await show(open); await load(); } }}>Delete all entries</button>}
        </div>)}
      <div className="row" style={{ marginTop: ".75rem" }}><button onClick={onClose}>Close</button></div>
    </div></div>
  );
}

function StringsModal({ strings, onClose, onSave }: { strings: Record<string, string>; onClose: () => void; onSave: (cmds: unknown[]) => Promise<void> }) {
  const [defaults, setDefaults] = useState<Record<string, string>>({}); const [vals, setVals] = useState<Record<string, string>>({ ...strings });
  useEffect(() => { api.get<Record<string, string>>("/api/strings").then(setDefaults).catch(() => {}); }, []);
  const changed = Object.keys(defaults).filter((k) => (vals[k] ?? "") !== (strings[k] ?? ""));
  return (
    <div className="modal" onClick={onClose}><div className="card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Words visitors see">
      <h2>Words visitors see</h2>
      <p className="muted small">Translate or reword the interface text your theme shows (buttons, labels, messages). Leave a box empty to use the default. For right-to-left languages, turn on “Right-to-left” under Design system → Dark mode &amp; direction.</p>
      <div className="strs">{Object.entries(defaults).map(([k, d]) => (
        <label key={k}><span>{d}</span><input value={vals[k] ?? ""} placeholder={d} dir="auto" onChange={(e) => setVals({ ...vals, [k]: e.target.value })} /></label>))}</div>
      <div className="row"><button className="primary" disabled={!changed.length} onClick={() => onSave(changed.map((k) => ({ op: "setString", key: k, value: vals[k] ?? "" })))}>Save{changed.length ? ` (${changed.length})` : ""}</button><button onClick={onClose}>Cancel</button></div>
    </div></div>
  );
}

// ---- button icon picker (FR-DS-02 / FR-DS-11) ----
type IconSet = { groups: Record<string, string[]>; icons: Record<string, string> };
let iconSet: Promise<IconSet> | null = null;
const loadIcons = () => (iconSet ??= api.get<IconSet>("/api/icons").catch((e) => { iconSet = null; throw e; }));
const Svg = ({ set, name }: { set: IconSet; name: string }) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: set.icons[name] ?? "" }} />;
function IconPicker({ label, value, onPick }: { label: string; value: string; onPick: (v: string) => void }) {
  const [set, setSet] = useState<IconSet | null>(null); const [open, setOpen] = useState(false); const [q, setQ] = useState("");
  useEffect(() => { loadIcons().then(setSet).catch(() => setSet(null)); }, []);
  const names = (g: string[]) => g.filter((n) => !q.trim() || n.includes(q.trim().toLowerCase()));
  return <div className="iconpick"><span className="lbl">{label}</span>
    <button type="button" className="iconpick-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>{value && set ? <Svg set={set} name={value} /> : null}<span>{value || "None"}</span></button>
    {open && set && <div className="iconpick-pop" role="dialog" aria-label="Choose an icon">
      <input type="search" placeholder="Search icons" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search icons" autoFocus />
      <button type="button" className="link" onClick={() => { onPick(""); setOpen(false); }}>No icon</button>
      {Object.entries(set.groups).map(([g, list]) => names(list).length > 0 && <div key={g}><h5 className="muted small">{g}</h5><div className="iconpick-grid">{names(list).map((n) => <button type="button" key={n} title={n} aria-label={n} aria-pressed={n === value} className={n === value ? "on" : ""} onClick={() => { onPick(n); setOpen(false); }}><Svg set={set} name={n} /></button>)}</div></div>)}
    </div>}
  </div>;
}


// ---- Phone check: every page at phone width, checked for what trips up a visitor on a small screen ----
type PageReport = { page: string; label: string; state: "waiting" | "running" | "done" | "error"; sideways?: boolean; findings: PageFinding[]; error?: string };
function PhoneCheck({ themeId, version, pages, onShow, onClose }: { themeId: string; version: number; pages: [string, string][]; onShow: (page: string, sectionId: string | null) => void; onClose: () => void }) {
  const [rows, setRows] = useState<PageReport[]>(pages.map(([p, l]) => ({ page: p, label: l, state: "waiting", findings: [] })));
  const [run, setRun] = useState(0); const frame = useRef<HTMLIFrameElement>(null);
  const [cap, setCap] = useState<{ ok: boolean; reason?: string } | null>(null); const [shot, setShot] = useState<{ device: "phone" | "tablet" | "desktop"; scale: 1 | 2; dark: boolean }>({ device: "phone", scale: 2, dark: false }); const [shooting, setShooting] = useState(""); const [shotErr, setShotErr] = useState("");
  useEffect(() => { api.get<{ screenshots: { ok: boolean; reason?: string } }>("/api/capabilities").then((r) => setCap(r.screenshots)).catch(() => setCap({ ok: false, reason: "Couldn't ask the server." })); }, []);
  const download = async (page: string) => {
    setShooting(page); setShotErr("");
    try {
      const res = await fetch(`/api/themes/${themeId}/screenshot`, { method: "POST", headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ page, ...shot, full: true }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `The screenshot failed (${res.status})`);
      const blob = await res.blob(); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `${page}.png`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { setShotErr((e as Error).message); }
    setShooting("");
  };
  useEffect(() => {
    let dead = false; const f = frame.current; if (!f) return;
    const load = (src: string) => new Promise<void>((res, rej) => { const t = setTimeout(() => rej(new Error("The page took too long to load")), 20000); f.onload = () => { clearTimeout(t); res(); }; f.src = src; });
    void (async () => {
      setRows(pages.map(([p, l]) => ({ page: p, label: l, state: "waiting", findings: [] })));
      for (const [p] of pages) {
        if (dead) return; setRows((r) => r.map((x) => (x.page === p ? { ...x, state: "running" } : x)));
        try {
          await load(`/api/themes/${themeId}/preview/${p}?v=${version}&pc=${run}`); await new Promise((r) => setTimeout(r, 500)); // let fonts, images and scripts settle
          const res = runPageChecks(f.contentWindow as Window); if (dead) return;
          setRows((r) => r.map((x) => (x.page === p ? { ...x, state: "done", sideways: res.sideways, findings: res.findings } : x)));
        } catch (e) { setRows((r) => r.map((x) => (x.page === p ? { ...x, state: "error", error: (e as Error).message } : x))); }
      }
    })();
    return () => { dead = true; };
  }, [run]);
  const done = rows.every((r) => r.state === "done" || r.state === "error"); const total = rows.reduce((n, r) => n + r.findings.length + (r.sideways && !r.findings.some((x) => x.kind === "overflow") ? 1 : 0), 0);
  const ICON: Record<string, string> = { overflow: "↔", contrast: "◐", "small-target": "☝", "small-text": "A" };
  return <div className="modal" onClick={onClose}><div className="card gallery" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Phone check">
    <h2>📱 Phone check</h2>
    <p className="muted small">Loads every page at 390 px wide and looks for sideways scrolling, text that is hard to read, tiny text and buttons too small to tap. It checks the page as it is built now, with sample posts. It doesn't replace holding a real phone.</p>
    <iframe ref={frame} title="Phone check page" sandbox="allow-scripts allow-same-origin" tabIndex={-1} aria-hidden="true" style={{ position: "fixed", left: "-9999px", top: 0, width: 390, height: 844, border: 0 }} />
    <p role="status" className="small"><b>{done ? (total ? `${total} thing${total === 1 ? "" : "s"} to look at` : "Everything checked looks fine on a phone") : "Checking…"}</b></p>
    {cap && (cap.ok
      ? <div className="row wrap small shotbar"><b>Screenshots</b><label>Size <select value={shot.device} onChange={(e) => setShot({ ...shot, device: e.target.value as "phone" })}><option value="phone">Phone (390 px)</option><option value="tablet">Tablet (820 px)</option><option value="desktop">Desktop (1280 px)</option></select></label>
          <label>Sharpness <select value={shot.scale} onChange={(e) => setShot({ ...shot, scale: Number(e.target.value) as 1 | 2 })}><option value={2}>2× (sharp)</option><option value={1}>1×</option></select></label><label className="check"><input type="checkbox" checked={shot.dark} onChange={(e) => setShot({ ...shot, dark: e.target.checked })} /> Dark mode</label>{shotErr && <span className="err" role="alert">{shotErr}</span>}</div>
      : <p className="muted small">Screenshots are off: {cap.reason}</p>)}
    <ul className="pcheck">{rows.map((r) => <li key={r.page} className={"pc-" + r.state}>
      <div className="pc-head"><b>{r.label}</b><span className="muted small">{r.state === "waiting" ? "waiting" : r.state === "running" ? "checking…" : r.state === "error" ? r.error : r.findings.length || r.sideways ? `${r.findings.length || 1} to look at` : "✓ fine"}</span>
        {cap?.ok && <button className="link small" disabled={!!shooting} onClick={() => void download(r.page)} title="Download a full-page screenshot">{shooting === r.page ? "Capturing…" : "📷 Screenshot"}</button>}
        <button className="link small" onClick={() => onShow(r.page, null)}>Open page</button></div>
      {r.sideways && !r.findings.some((x) => x.kind === "overflow") && <p className="small pc-f">↔ The page scrolls sideways on a phone.</p>}
      {r.findings.length > 0 && <ul>{r.findings.map((f, i) => <li key={i} className="small pc-f"><span aria-hidden="true">{ICON[f.kind]}</span> {f.message}{f.sectionType ? <span className="muted"> · {f.sectionType}</span> : ""} <button className="link small" onClick={() => onShow(r.page, f.sectionId)}>Show</button></li>)}</ul>}
    </li>)}</ul>
    <div className="row"><button onClick={() => setRun((n) => n + 1)} disabled={!done}>Check again</button><button onClick={onClose}>Close</button></div>
  </div></div>;
}
