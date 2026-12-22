import type { Theme } from "./model.ts";
import { TEMPLATES, createFromTemplate } from "./templates.ts";
import { contrastWarnings } from "./contrast.ts";
import type { ThemeBrief } from "./brief.ts";

/**
 * The anti-generic check (FR-AI-06): finds the usual tells of a theme that was generated without thought.
 * `blocking` findings (filler copy, starter-shaped pages) must be fixed before an AI caller reports success; `advisory` ones are listed.
 */
export interface GenericFinding { code: string; severity: "blocking" | "advisory"; message: string; page?: string; sectionId?: string }

const FILLER: [RegExp, string][] = [
  [/lorem ipsum|dolor sit amet/i, "lorem ipsum"],
  [/welcome to (our|my|the) (website|site|blog|store)/i, "\"Welcome to our website\""],
  [/unlock the (power|potential)/i, "\"Unlock the power of\""],
  [/\belevate your\b/i, "\"Elevate your\""],
  [/\b(seamless(ly)?|cutting[- ]edge|state[- ]of[- ]the[- ]art|game[- ]changer|next[- ]level|world[- ]class|revolutionary|supercharge)\b/i, "a marketing cliché"],
  [/\b(your|our) (one[- ]stop|journey) /i, "a stock slogan"],
  [/\b(placeholder|your (title|text|headline|tagline) here|click to edit|coming soon\.{0,3}$)/i, "placeholder text"],
];
const EMOJI = /\p{Extended_Pictographic}/u;
const IMAGE_KEY = /(image|photo|avatar|logo|cover|poster)$/i;
const STOP = new Set("this that with from your have will they their about which what when where there these those into more than also been were them then some such only over just like make most very each other".split(" "));

type Str = { value: string; key: string; page: string; sectionId: string };
function strings(theme: Theme): Str[] {
  const out: Str[] = []; const walk = (v: unknown, key: string, page: string, sectionId: string) => {
    if (typeof v === "string") out.push({ value: v, key, page, sectionId });
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key, page, sectionId));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k, page, sectionId);
  };
  walk(theme.header.settings, "", "header", theme.header.id); walk(theme.footer.settings, "", "footer", theme.footer.id);
  for (const [page, list] of Object.entries(theme.pages)) for (const s of list) walk(s.settings, "", page, s.id);
  return out;
}
const hueOf = (hex: string): number | null => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex); if (!m) return null; const n = parseInt(m[1], 16); const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 0.08) return null;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return Math.round(((h * 60) + 360) % 360);
};
const firstFont = (s: string) => s.split(",")[0].replace(/["']/g, "").trim().toLowerCase();

let starterShapes: string[] | null = null;
const shapes = () => starterShapes ??= TEMPLATES.filter((t) => t.id !== "blank").map((t) => createFromTemplate(t.id, "x", "x").pages.home.map((s) => s.type).join(">")).filter((s) => s.split(">").length >= 3);

export function antiGenericCheck(theme: Theme, brief?: ThemeBrief): GenericFinding[] {
  const out: GenericFinding[] = []; const seen = new Set<string>();
  const strs = strings(theme);
  // Copy
  for (const s of strs) for (const [re, label] of FILLER) {
    if (!re.test(s.value)) continue; const id = `${s.sectionId}:${label}`; if (seen.has(id)) continue; seen.add(id);
    out.push({ code: "filler-copy", severity: "blocking", page: s.page, sectionId: s.sectionId, message: `Filler copy (${label}) in "${s.value.slice(0, 60)}". Replace it with the person's own words from the brief.` });
  }
  for (const s of strs) {
    if (/title|heading|headline|label/i.test(s.key) && EMOJI.test(s.value)) out.push({ code: "emoji-icon", severity: "advisory", page: s.page, sectionId: s.sectionId, message: `Emoji in "${s.value.slice(0, 40)}": use the icon picker instead.` });
    if (/title|heading|headline/i.test(s.key) && /!\s*$/.test(s.value) && (s.value.match(/!/g)?.length ?? 0) >= 1 && s.value.length < 80) out.push({ code: "exclamation", severity: "advisory", page: s.page, sectionId: s.sectionId, message: `Heading ends in "!": "${s.value.slice(0, 40)}".` });
    if (IMAGE_KEY.test(s.key) && /^https?:\/\//i.test(s.value) && !/^https:\/\/(images\.unsplash\.com|images\.pexels\.com)\//i.test(s.value)) out.push({ code: "foreign-image", severity: "advisory", page: s.page, sectionId: s.sectionId, message: `Image ${s.value.slice(0, 60)} is not from the library or a connected provider. Use import_image so it has alt text and credit.` });
  }
  // Template shape
  const home = theme.pages.home.map((s) => s.type);
  if (home.length >= 3 && shapes().includes(home.join(">"))) out.push({ code: "starter-shape", severity: "blocking", page: "home", message: "The home page has exactly the section order of a starter template. Reorder or replace sections so the order follows this site's content." });
  for (const [page, list] of Object.entries(theme.pages)) {
    let run = 1; for (let i = 1; i < list.length; i++) { run = list[i].type === list[i - 1].type ? run + 1 : 1; if (run === 3) out.push({ code: "repeated-type", severity: "blocking", page, sectionId: list[i].id, message: `Three "${list[i].type}" sections in a row on ${page}. Vary the layout or merge them.` }); }
  }
  const openers = Object.entries(theme.pages).filter(([, l]) => l.length).map(([, l]) => `${l[0].type}:${JSON.stringify(l[0].settings.layout ?? l[0].settings.variant ?? "")}`);
  if (openers.length >= 4 && new Set(openers).size === 1) out.push({ code: "same-opener", severity: "blocking", message: "Every page opens with the same section and layout. Let pages differ where their content differs." });
  // Design restraint
  const d = theme.design; const fonts = new Set([firstFont(d.fontHeading), firstFont(d.fontBody)]);
  if (fonts.size > 2 || theme.design.fonts.length > 2) out.push({ code: "fonts", severity: "advisory", message: "More than two font families. Use one or two." });
  const bh = hueOf(d.brand);
  for (const k of ["text", "muted", "surface", "bg"] as const) { const h = hueOf(d[k]); if (h !== null && bh !== null && Math.abs(((h - bh + 540) % 360) - 180) > 60 && k !== "text") { out.push({ code: "accent-colours", severity: "advisory", message: `The ${k} colour has a hue unrelated to the brand colour. Use one accent plus neutrals derived from it.` }); break; }
  }
  if (bh !== null && bh >= 255 && bh <= 275 && d.brand.toLowerCase() === "#4f46e5") out.push({ code: "default-brand", severity: "advisory", message: "The brand colour is still the editor's default indigo. Take it from the brief." });
  for (const w of contrastWarnings(d)) out.push({ code: "contrast", severity: "blocking", message: w.message });
  // Real content
  if (brief) {
    const words = new Set(Object.values(brief.areas).flatMap((a) => (a?.value ?? "").toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).filter((w) => !STOP.has(w)));
    const copy = strs.filter((s) => s.page === "home" && /title|heading|headline|text|body|description|subtitle/i.test(s.key) && s.value.split(/\s+/).length >= 4);
    if (words.size && copy.length >= 3) { const hit = copy.filter((s) => (s.value.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).some((w) => words.has(w))).length;
      if (hit / copy.length < 0.3) out.push({ code: "untraceable-copy", severity: "advisory", page: "home", message: `Only ${hit} of ${copy.length} home page text blocks use words from the brief. Write copy from the person's real content.` }); }
  }
  return out;
}
export const blockingFindings = (f: GenericFinding[]) => f.filter((x) => x.severity === "blocking");
