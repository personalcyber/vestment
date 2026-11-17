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
