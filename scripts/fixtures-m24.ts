// Tabs and expandable features on real theme output.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createFromTemplate("blank", "N", "n"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
t = applyCommand(t, { op: "addSection", page: "home", type: "tabs", settings: { background: "glow" } });
t = applyCommand(t, { op: "addSection", page: "home", type: "feature-accordion", settings: { single: true, background: "dots" } });
const f = buildTheme(t, { minify: true }).files; // exercises the minified build too
writeFileSync(`${out}/home.html`, renderPage(t, "home", { assetBase: "/assets/", files: f })); writeFileSync(`${out}/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/main.js`, f.get("assets/js/main.js") as string);
