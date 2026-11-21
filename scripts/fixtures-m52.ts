// Real theme output with a package builder, a study deck and surprise me, for the browser check and the visual polish pass.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(`${out}/css`, { recursive: true }); mkdirSync(`${out}/js`, { recursive: true });
let t = createTheme("Tools2", "tools2");
for (const type of ["package-builder", "study-deck", "surprise-me"]) t = applyCommand(t, { op: "addSection", page: "home", type, settings: type === "package-builder" ? { buttonUrl: "mailto:hello@example.com" } : {} });
writeFileSync(`${out}/home.html`, renderPage(t, "home", { assetBase: "./" }));
const f = buildTheme(t, { minify: true }).files; writeFileSync(`${out}/css/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/js/main.js`, f.get("assets/js/main.js") as string);
