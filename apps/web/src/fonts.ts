/** Font choices for the design panel. A value is a CSS font stack, exactly what the theme stores. */
export type FontOpt = { label: string; value: string };

export const SYSTEM_FONTS: FontOpt[] = [
  { label: "System sans-serif", value: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { label: "Helvetica / Arial", value: '"Helvetica Neue", Arial, system-ui, sans-serif' },
  { label: "Georgia (serif)", value: 'Georgia, "Times New Roman", serif' },
  { label: "Palatino (serif)", value: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif' },
  { label: "System monospace", value: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
];

/** The fonts Ghost offers under Design → Typography. Deploy saves a matching one to the site, and Ghost then loads it for visitors. */
const GHOST_HEADING = ["Cardo", "Chakra Petch", "Fira Mono", "Fira Sans", "IBM Plex Serif", "Inter", "JetBrains Mono", "Libre Baskerville", "Lora", "Manrope", "Merriweather", "Noto Sans", "Noto Serif", "Nunito", "Old Standard TT", "Poppins", "Roboto", "Rufina", "Space Grotesk", "Space Mono", "Tenor Sans"];
const GHOST_BODY = ["Fira Mono", "Fira Sans", "IBM Plex Serif", "Inter", "JetBrains Mono", "Lora", "Manrope", "Merriweather", "Noto Sans", "Noto Serif", "Nunito", "Poppins", "Roboto", "Space Mono"];
const SERIF = new Set(["Cardo", "IBM Plex Serif", "Libre Baskerville", "Lora", "Merriweather", "Noto Serif", "Old Standard TT", "Rufina"]);
const MONO = new Set(["Fira Mono", "JetBrains Mono", "Space Mono"]);
const stack = (n: string) => `${n}, ${SERIF.has(n) ? "Georgia, serif" : MONO.has(n) ? "ui-monospace, monospace" : "system-ui, sans-serif"}`;

export const ghostFonts = (role: "heading" | "body"): FontOpt[] => (role === "heading" ? GHOST_HEADING : GHOST_BODY).map((n) => ({ label: n, value: stack(n) }));
export const uploadedStack = (family: string) => `"${family}", system-ui, sans-serif`;
