/** WCAG contrast checks for the colours a person picks in Design → Colors (NFR-06). Pure, no dependencies, safe to import from the web app. */
export interface ContrastDesign { brand: string; bg: string; text: string; muted: string; surface: string; darkMode?: string; dark?: { bg: string; text: string; muted: string; surface: string } }
export interface ContrastWarning { id: string; message: string; ratio: number; need: number }

const rgb = (h: string): [number, number, number] | null => { const m = /^#([0-9a-f]{6})$/i.exec(h.trim()); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as [number, number, number] : null; };
const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const luminance = (h: string): number => { const c = rgb(h); return c ? 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]) : 0; };
export const ratio = (a: string, b: string): number => { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
/** The theme lightens the brand for text in dark mode (60% brand, 40% white); mirror that here. */
const lift = (h: string): string => { const c = rgb(h); return c ? "#" + c.map((v) => Math.round(v * 0.6 + 255 * 0.4).toString(16).padStart(2, "0")).join("") : h; };
const r1 = (n: number) => Math.round(n * 100) / 100;

export function contrastWarnings(d: ContrastDesign): ContrastWarning[] {
  const out: ContrastWarning[] = [];
  const need = (id: string, label: string, fg: string, bg: string, min: number) => { const r = ratio(fg, bg); if (rgb(fg) && rgb(bg) && r < min) out.push({ id, message: `${label}: ${r1(r)}:1 (needs ${min}:1)`, ratio: r1(r), need: min }); };
  need("text-bg", "Text on background", d.text, d.bg, 4.5);
  need("muted-bg", "Muted text on background", d.muted, d.bg, 4.5); need("muted-surface", "Muted text on cards", d.muted, d.surface, 4.5);
  need("brand-bg", "Brand-coloured links and headings on background", d.brand, d.bg, 4.5); need("brand-surface", "Brand-coloured links on cards", d.brand, d.surface, 4.5);
  // Button text is white or black, whichever reads better on the brand colour, so it always reaches at least 4.58:1 and needs no check.
  if (d.darkMode && d.darkMode !== "off" && d.dark) {
    need("dark-text", "Dark mode: text on background", d.dark.text, d.dark.bg, 4.5); need("dark-muted", "Dark mode: muted text on background", d.dark.muted, d.dark.bg, 4.5); need("dark-muted-surface", "Dark mode: muted text on cards", d.dark.muted, d.dark.surface, 4.5);
    need("dark-brand", "Dark mode: brand-coloured links on background", lift(d.brand), d.dark.bg, 4.5);
  }
  return out;
}
