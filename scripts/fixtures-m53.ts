// Real theme output for the page-background check: the same page with a fixed picture, a scrolling picture and a dark picture.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; const img = process.argv[3]; mkdirSync(`${out}/css`, { recursive: true }); mkdirSync(`${out}/js`, { recursive: true });
const base = () => { let t = createTheme("Bg", "bg"); const add = (settings: Record<string, unknown>) => { t = applyCommand(t, { op: "addSection", page: "home", type: "text", settings }); };
  add({ title: "Transparent section", text: "No background of its own.", background: "none" }); add({ title: "Spacer", text: "x", spaceAbove: 6, spaceBelow: 6 }); add({ title: "Glass section", text: "A see-through panel.", background: "glass" }); add({ title: "Spacer two", text: "y", spaceAbove: 6, spaceBelow: 6 }); return t; };
const variants: Record<string, Record<string, unknown>> = { fixed: { effect: "fixed" }, scroll: { effect: "scroll" }, dark: { effect: "fixed", tone: "dark", overlay: 50 } };
let last = base();
for (const [name, extra] of Object.entries(variants)) { const t = applyCommand(base(), { op: "setPageBackground", page: "home", background: { image: img, ...extra } } as any); last = t; writeFileSync(`${out}/${name}.html`, renderPage(t, "home", { assetBase: "./" })); }
const f = buildTheme(last, { minify: true }).files; writeFileSync(`${out}/css/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/js/main.js`, f.get("assets/js/main.js") as string);
