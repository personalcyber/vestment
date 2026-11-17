// Real theme output with an uploaded font, for the browser check of custom fonts.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; const src = process.argv[3]; rmSync(out, { recursive: true, force: true });
const bytes = new Uint8Array(readFileSync(src)); const file = "b".repeat(32) + ".ttf";
let t = createFromTemplate("blank", "F", "f");
t = applyCommand(t, { op: "addSection", page: "home", type: "text", settings: { title: "Headline in custom font", text: "Body text" } });
t = applyCommand(t, { op: "updateDesign", patch: { fonts: [{ family: "Upload Face", file: `asset:${file}`, weight: 700, style: "normal" }], fontHeading: '"Upload Face", serif' } });
const b = buildTheme(t, { assets: (f) => (f === file ? { bytes, ext: "ttf" } : undefined) });
for (const [p, c] of b.files) { const full = join(out, p); mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, c as any); }
writeFileSync(join(out, "page.html"), renderPage(t, "home", { assetBase: "/assets/", files: b.files }));
