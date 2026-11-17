/** Fixes inside a Ghost post's own content (its Lexical document): image descriptions and heading levels. Pure: no network. */

type Node = Record<string, any>;
const walk = (n: Node, fn: (n: Node) => void) => { fn(n); for (const c of Array.isArray(n.children) ? n.children : []) walk(c, fn); };

/** Make an image address comparable: drop the site origin, Ghost's placeholder, and resize/format path segments. */
export function imageKey(src: string): string {
  let s = String(src ?? "").trim().replace(/^__GHOST_URL__/, "");
  try { s = new URL(s, "http://x.invalid").pathname; } catch { /* keep */ }
  const i = s.indexOf("/content/images/"); if (i >= 0) s = s.slice(i);
  return s.replace(/\/size\/w\d+(h\d+)?\//, "/").replace(/\/format\/[a-z0-9]+\//, "/");
}
const textOf = (n: Node): string => { let t = ""; walk(n, (x) => { if (x.type === "text" || x.type === "extended-text") t += String(x.text ?? ""); }); return t.trim(); };

export function parseLexical(raw: unknown): Node | null {
  try { const d = typeof raw === "string" ? JSON.parse(raw) : raw; return d && typeof d === "object" && (d as Node).root?.children ? (d as Node) : null; } catch { return null; }
}

export interface PostImage { src: string; alt: string }
/** Every image in the post (image cards and gallery images) with its current description. */
export function lexicalImages(doc: Node): PostImage[] {
  const out: PostImage[] = [];
  walk(doc.root, (n) => {
    if (n.type === "image" && n.src) out.push({ src: String(n.src), alt: String(n.alt ?? "") });
    if (n.type === "gallery" && Array.isArray(n.images)) for (const im of n.images) if (im?.src) out.push({ src: String(im.src), alt: String(im.alt ?? "") });
  });
  return out;
}

/** Write descriptions for images that have none. `alts` maps an image address (any form) to its text. Existing descriptions are never replaced. */
export function setLexicalAlts(doc: Node, alts: Map<string, string>): { doc: Node; changed: number } {
  const d = structuredClone(doc); let changed = 0;
  const want = new Map([...alts].map(([k, v]) => [imageKey(k), v]));
  const fill = (n: Node) => { const a = want.get(imageKey(n.src)); if (a && !String(n.alt ?? "").trim()) { n.alt = a; changed++; } };
  walk(d.root, (n) => { if (n.type === "image" && n.src) fill(n); if (n.type === "gallery" && Array.isArray(n.images)) for (const im of n.images) if (im?.src) fill(im); });
  return { doc: d, changed };
}

export interface HeadingChange { text: string; from: string; to: string }
/** Headings inside the post body belong under the page's own title (H1): promote nothing, demote H1s to H2 and close any skipped level (H2 then H4 becomes H2, H3). */
export function planHeadings(doc: Node): { doc: Node; changes: HeadingChange[] } {
  const d = structuredClone(doc); const changes: HeadingChange[] = []; let prev = 1;
  walk(d.root, (n) => {
    if ((n.type !== "heading" && n.type !== "extended-heading") || !/^h[1-6]$/.test(String(n.tag))) return;
    const from = +String(n.tag)[1]; let to = Math.max(from, 2); if (to > prev + 1) to = prev + 1;
    if (to !== from) { changes.push({ text: textOf(n).slice(0, 80), from: `H${from}`, to: `H${to}` }); n.tag = `h${to}`; }
    prev = to;
  });
  return { doc: d, changes };
}
