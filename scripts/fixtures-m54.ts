// Real theme output for the sticky-footer check: a page with almost no content and a page with a lot.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(`${out}/css`, { recursive: true }); mkdirSync(`${out}/js`, { recursive: true });
let t = createFromTemplate("blank", "Short", "short"); t = applyCommand(t, { op: "addSection", page: "home", type: "text", settings: { title: "Just a little", text: "Hardly any content." } });
writeFileSync(`${out}/short.html`, renderPage(t, "home", { assetBase: "./" }));
let l = createFromTemplate("blank", "Long", "long"); for (let i = 0; i < 6; i++) l = applyCommand(l, { op: "addSection", page: "home", type: "text", settings: { title: `Block ${i}`, text: "x", spaceAbove: 4, spaceBelow: 4 } });
writeFileSync(`${out}/long.html`, renderPage(l, "home", { assetBase: "./" }));
let e = createFromTemplate("blank", "Empty", "empty"); writeFileSync(`${out}/empty.html`, renderPage(e, "error", { assetBase: "./" }));
const f = buildTheme(l, { minify: true }).files; writeFileSync(`${out}/css/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/js/main.js`, f.get("assets/js/main.js") as string);
