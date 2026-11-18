import { useEffect, useMemo, useRef, useState } from "react";
import type { SectionMeta } from "./api.ts";

type Mine = { id: string; name: string; type: string; settings: Record<string, unknown> };
const PW = 1200, PH = 600; // the size a section is drawn at before it is scaled down to a card

/** A picture of one section, drawn by the server with the theme's own colours. Loaded only when it scrolls into view. */
function Thumb({ themeId, type, page, rev, scale }: { themeId: string; type: string; page: string; rev: number; scale: number }) {
  const box = useRef<HTMLDivElement>(null); const [on, setOn] = useState(false);
  useEffect(() => {
    const el = box.current; if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setOn(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setOn(true); io.disconnect(); } }, { rootMargin: "300px" }); io.observe(el); return () => io.disconnect();
  }, []);
  return (
    <div className="pk-thumb" ref={box} aria-hidden="true">
      {on && <iframe title="" tabIndex={-1} sandbox="allow-same-origin allow-scripts" src={`/api/themes/${themeId}/section-preview/${encodeURIComponent(type)}?page=${encodeURIComponent(page)}&v=${rev}`} style={{ width: PW, height: PH, transform: `scale(${scale})` }} />}
    </div>);
}

/** The visual "Add section" picker: search, categories and a picture of every section. */
export function SectionPicker({ themeId, page, rev, sections, groups, mine, where, onAdd, onClose }: {
  themeId: string; page: string; rev: number; sections: SectionMeta[]; groups: [string, SectionMeta[]][]; mine: Mine[]; where: string;
  onAdd: (type: string, settings: Record<string, unknown> | undefined) => void; onClose: () => void;
}) {
  const [q, setQ] = useState(""); const [cat, setCat] = useState("All"); const [keep, setKeep] = useState(false); const [added, setAdded] = useState("");
  const grid = useRef<HTMLDivElement>(null); const search = useRef<HTMLInputElement>(null); const dlg = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);
  useEffect(() => { search.current?.focus(); }, []);
  useEffect(() => { // thumbnails shrink to fit whatever width a card has
    const g = grid.current; if (!g) return; const fit = () => { const c = g.querySelector<HTMLElement>(".pk-thumb"); if (c && c.clientWidth) setScale(c.clientWidth / PW); };
    fit(); if (typeof ResizeObserver === "undefined") return; const ro = new ResizeObserver(fit); ro.observe(g); return () => ro.disconnect();
  }, [cat, q]);
  const usable = (m: Mine) => sections.some((s) => s.type === m.type);
  const needle = q.trim().toLowerCase();
  const match = (m: SectionMeta) => !needle || m.label.toLowerCase().includes(needle) || m.category.toLowerCase().includes(needle) || m.type.includes(needle);
  const shown = useMemo(() => (cat === "My sections" ? [] : groups.filter(([c]) => cat === "All" || c === cat).map(([c, ms]) => [c, ms.filter(match)] as [string, SectionMeta[]]).filter(([, ms]) => ms.length)), [groups, cat, needle]); // eslint-disable-line react-hooks/exhaustive-deps
  const myShown = mine.filter((m) => usable(m) && (cat === "All" || cat === "My sections") && (!needle || m.name.toLowerCase().includes(needle)));
  const total = shown.reduce((n, [, ms]) => n + ms.length, 0) + myShown.length;
  const pick = (type: string, settings: Record<string, unknown> | undefined, label: string) => { onAdd(type, settings); if (keep) { setAdded(label); } else onClose(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key === "/" && document.activeElement !== search.current) { e.preventDefault(); search.current?.focus(); return; }
    if (e.key === "Tab") { const f = [...(dlg.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input,[href]") ?? [])].filter((x) => x.offsetParent !== null); if (!f.length) return; const i = f.indexOf(document.activeElement as HTMLElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
  };
  const cats = ["All", ...(mine.some(usable) ? ["My sections"] : []), ...groups.map(([c]) => c)];
  const count = (c: string) => (c === "All" ? sections.length : c === "My sections" ? mine.filter(usable).length : groups.find(([g]) => g === c)?.[1].length ?? 0);
  return (
    <div className="modal pk-modal" onClick={onClose}>
      <div className="pk" ref={dlg} role="dialog" aria-modal="true" aria-label="Add a section" onClick={(e) => e.stopPropagation()} onKeyDown={onKey}>
        <header className="pk-head">
          <div><h2>Add a section</h2><p className="muted small">It goes {where}. Click a section to add it.</p></div>
          <input ref={search} type="search" className="pk-search" placeholder="Search sections…  (press / to jump here)" aria-label="Search sections" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="pk-keep small"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep open to add several</label>
          <button onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="pk-body">
          <nav className="pk-cats" aria-label="Section groups">
            {cats.map((c) => <button key={c} className={"pk-cat" + (cat === c ? " on" : "")} aria-pressed={cat === c} onClick={() => setCat(c)}>{c === "My sections" ? "★ " : ""}{c}<span className="count">{count(c)}</span></button>)}
          </nav>
          <div className="pk-main" ref={grid}>
            {added && <p className="okmsg small" role="status">Added {added}. Pick another, or close when you are done.</p>}
            {myShown.length > 0 && <section><h3 className="pk-h">★ My sections</h3><div className="pk-grid">{myShown.map((m) => (
              <button key={m.id} className="pk-card" onClick={() => pick(m.type, m.settings, m.name)} aria-label={`Add ${m.name} ${where}`}><div className="pk-thumb pk-star">★</div><span className="pk-name">{m.name}</span><span className="pk-cat-chip">Saved</span></button>))}</div></section>}
            {shown.map(([c, ms]) => (
              <section key={c}><h3 className="pk-h">{c} <span className="count">{ms.length}</span></h3>
                <div className="pk-grid">{ms.map((m) => (
                  <button key={m.type} className="pk-card" onClick={() => pick(m.type, undefined, m.label)} aria-label={`Add ${m.label} ${where}`} aria-describedby={m.description ? `pk-d-${m.type}` : undefined} data-type={m.type}>
                    <span className="pk-thumbwrap"><Thumb themeId={themeId} type={m.type} page={page} rev={rev} scale={scale} />{m.description && <span className="pk-desc" id={`pk-d-${m.type}`}>{m.description}</span>}</span><span className="pk-name">{m.label}</span><span className="pk-add" aria-hidden="true">+ Add</span>
                  </button>))}</div></section>))}
            {total === 0 && <p className="muted">No section matches “{q}”.</p>}
          </div>
        </div>
      </div>
    </div>);
}
