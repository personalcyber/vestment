import type { PageType, Section, Theme } from "./model.ts";

/** What an audit issue is about, so the editor can select the element that causes it (FR-SEO-05). */
export type FocusFind = "placeholder_link" | "img_alt_missing";
export interface FocusHit { id: string; note: string }

const blank = (v: unknown) => typeof v === "string" && (v.trim() === "" || v.trim() === "#");
const filled = (v: unknown) => typeof v === "string" && v.trim() !== "" && v.trim() !== "#";
const objects = (v: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] => {
  if (Array.isArray(v)) v.forEach((x) => objects(x, out)); else if (v && typeof v === "object") { out.push(v as Record<string, unknown>); Object.values(v).forEach((x) => objects(x, out)); }
  return out;
};
/** "primaryUrl" -> "primary", "url" -> "" ; the words a button's text might be stored under. */
const labelKeys = (prefix: string) => (prefix ? [`${prefix}Label`, `${prefix}Text`, `${prefix}Title`] : ["label", "title", "name", "text", "buttonLabel"]);

/** A visible link/button whose address is empty or "#": it has text but nowhere to go. */
const hasPlaceholderLink = (s: Section) => objects(s.settings).some((o) => Object.keys(o).some((k) => {
  const m = /^(.*?)(url|link)$/i.exec(k); if (!m || !blank(o[k])) return false;
  return labelKeys(m[1]).some((lk) => filled(o[lk]));
}));
/** An image that is set but has no description. */
const hasMissingAlt = (s: Section) => objects(s.settings).some((o) => Object.keys(o).some((k) => {
  if (!/^(image|photo|avatar|logo|cover)$/i.test(k) || !filled(o[k])) return false;
  const alt = ["alt", `${k}Alt`, "imageAlt"].find((a) => a in o); return alt !== undefined && blank(o[alt]);
}));

/** The first section on `page` (then the header and footer, which appear on every page) that causes the issue. */
export function findSectionFor(theme: Theme, page: PageType, find: FocusFind): FocusHit | null {
  const test = find === "placeholder_link" ? hasPlaceholderLink : hasMissingAlt;
  const hit = [...(theme.pages[page] ?? []), theme.header, theme.footer].find(test);
  if (!hit) return null;
  return { id: hit.id, note: find === "placeholder_link" ? "Selected the first button or link that has no address yet." : "Selected the first image that has no description." };
}

/** An image that is set but has no description, and where to write one (FR-SEO-06). */
export interface AltTarget { sectionId: string; path: (string | number)[]; altKey: string; ref: string }
const isImageKey = (k: string) => /^(image|photo|avatar|logo|cover)$/i.test(k);
const emptyAlt = (v: unknown) => typeof v === "string" && v.trim() === "";
export function missingAlts(theme: Theme): AltTarget[] {
  const out: AltTarget[] = [];
  const visit = (sectionId: string, v: unknown, path: (string | number)[]) => {
    if (Array.isArray(v)) { v.forEach((x, i) => visit(sectionId, x, [...path, i])); return; }
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) {
      if (isImageKey(k) && filled(o[k])) { const alt = ["alt", `${k}Alt`, "imageAlt"].find((a) => a in o); if (alt && emptyAlt(o[alt])) out.push({ sectionId, path, altKey: alt, ref: String(o[k]) }); }
      else visit(sectionId, o[k], [...path, k]);
    }
  };
  for (const s of [...Object.values(theme.pages).flat(), theme.header, theme.footer]) visit(s.id, s.settings, []);
  return out;
}
/** Commands that write the given descriptions, one updateSection per section (so one undo step covers all of them). */
export function altCommands(theme: Theme, filled: { target: AltTarget; alt: string }[]): { op: "updateSection"; id: string; settings: Record<string, unknown> }[] {
  const all = [...Object.values(theme.pages).flat(), theme.header, theme.footer]; const bySection = new Map<string, Record<string, unknown>>();
  for (const { target, alt } of filled) {
    const sec = all.find((s) => s.id === target.sectionId); if (!sec) continue;
    const settings = bySection.get(sec.id) ?? (structuredClone(sec.settings) as Record<string, unknown>); bySection.set(sec.id, settings);
    let cur: any = settings; for (const p of target.path) cur = cur?.[p]; if (cur && typeof cur === "object") cur[target.altKey] = alt;
  }
  return [...bySection].map(([id, settings]) => ({ op: "updateSection" as const, id, settings }));
}
