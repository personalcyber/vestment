/** Escape user text for safe inclusion in a Handlebars template as literal HTML. */
export function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;")
    .replace(/\{/g, "&#123;").replace(/\}/g, "&#125;");
}
/** Allow only safe URL schemes; anything else becomes "#". */
export function url(v: unknown): string {
  const s = String(v ?? "").trim();
  if (s === "") return "#";
  if (/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(s)) return esc(s);
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return "#"; // javascript:, data:, etc.
  return esc("https://" + s); // FR-MN-08: add https:// when omitted
}
export const uid = () => "s_" + crypto.randomUUID().replace(/-/g, "").slice(0, 10);
/** Strip </style> and friends from user CSS so it cannot break out of its tag. */
export const safeCss = (css: string) => css.replace(/<\/?style/gi, "");
