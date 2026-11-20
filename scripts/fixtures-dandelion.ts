// Real theme output for the Literary (Dandelion-style) starter, for the browser check.
import { writeFileSync, mkdirSync } from "node:fs";
import { buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createFromTemplate("dandelion", "Dandelion", "dandelion");
const pages = ["home", "post", "custom-membership", "custom-authors"] as const;
for (const p of pages) writeFileSync(`${out}/${p}.html`, renderPage(t, p, { assetBase: "./" }));
const f = buildTheme(t).files;
writeFileSync(`${out}/screen.css`, f.get("assets/css/screen.css") as string);
writeFileSync(`${out}/main.js`, f.get("assets/js/main.js") as string);
