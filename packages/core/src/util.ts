/** Escape user text for safe inclusion in a Handlebars template as literal HTML. */
export function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;")
    .replace(/\{/g, "&#123;").replace(/\}/g, "&#125;");
}
/** Allow only safe URL schemes; an unsafe one becomes "#". An empty address, or a bare "#", is a link left unset: it goes to the home page ("/") instead of nowhere. */
export function url(v: unknown): string {
  const s = String(v ?? "").trim();
  if (s === "" || s === "#") return "/";
  if (/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(s)) return esc(s);
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return "#"; // javascript:, data:, etc.
  return esc("https://" + s); // FR-MN-08: add https:// when omitted
}
export const uid = () => "s_" + crypto.randomUUID().replace(/-/g, "").slice(0, 10);
/** Strip </style> and friends from user CSS so it cannot break out of its tag. */
export const safeCss = (css: string) => css.replace(/<\/?style/gi, "");

/** Normalise a Ghost menu link: relative paths and #anchors stay, a bare domain gets https:// (FR-MN-08), unsafe schemes are rejected. */
export function menuUrl(raw: string): string {
  const v = String(raw ?? "").trim();
  if (!v) throw new Error("Link URL is required");
  if (/^(\/|#)/.test(v) || /^(https?:\/\/|mailto:|tel:)/i.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) throw new Error(`Unsupported link scheme in "${v.slice(0, 40)}"`);
  return "https://" + v;
}
/** Ghost redirects.json entry from a simple path: exact match with optional trailing slash. */
export function redirectRegex(from: string): string {
  return "^" + from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\/+$/, "") + "/?$";
}
/** Unguessable public key for a form (it appears in the deployed site's HTML, so it is an address, not a secret). */
export const newFormKey = () => "f_" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);

/** Ghost navigation is a flat list. A link whose label starts with a marker is a dropdown child of the link above it (the theme's script nests it). */
export type DropdownMarker = "-" | ">" | "|";
export const DROPDOWN_MARKERS: DropdownMarker[] = ["-", ">", "|"];
/** `>`, `|` or `»` (spaces after are optional) or `-` / `–` (a space is required, so "-5% sale" stays an ordinary link). The same rule is in the theme's script (engine.ts). */
const DROPDOWN_RE = /^(?:[>|\u00BB]\s*|[-\u2013]\s+)(\S.*)$/;
export function splitDropdown(label: string): { child: boolean; label: string } {
  const m = DROPDOWN_RE.exec(label.trim()); return m ? { child: true, label: m[1].trim() } : { child: false, label };
}
export function flattenMenu(links: { label: string; url: string; dropdown?: boolean }[], marker: DropdownMarker = "-"): { label: string; url: string }[] {
  return links.map((l, i) => ({ label: l.dropdown && i > 0 ? `${marker} ${l.label}` : l.label, url: l.url }));
}
/** Which marker a menu read back from Ghost already uses for its children (so new links match it), or "-" when it has none. */
export function markerOf(flat: { label: string }[]): DropdownMarker {
  for (const l of flat.slice(1)) { const m = /^\s*([>|-])/.exec(l.label); if (m && splitDropdown(l.label).child) return m[1] as DropdownMarker; }
  return "-";
}
/** Reverse of flattenMenu, for a menu read back from Ghost. */
export function parseMenu(flat: { label: string; url: string }[]): { label: string; url: string; dropdown: boolean }[] {
  return flat.map((l, i) => { const s = splitDropdown(l.label); return s.child && i > 0 ? { label: s.label.slice(0, 58), url: l.url, dropdown: true } : { label: l.label.slice(0, 58), url: l.url, dropdown: false }; });
}

/** Cross-fade length of the Ken Burns section background, as a share of the time one photo is shown. */
export const KB_FADE: Record<string, number> = { quick: 0.15, smooth: 0.25, slow: 0.4 };
