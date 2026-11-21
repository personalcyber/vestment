// Real theme output with a package builder, a study deck and surprise me, for the browser check and the visual polish pass.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(`${out}/css`, { recursive: true }); mkdirSync(`${out}/js`, { recursive: true });
let t = createTheme("Tools2", "tools2");
for (const type of ["package-builder", "study-deck", "surprise-me"]) t = applyCommand(t, { op: "addSection", page: "home", type, settings: type === "package-builder" ? { buttonUrl: "mailto:hello@example.com" } : {} });
t = applyCommand(t, { op: "addSection", page: "home", type: "study-deck", settings: { cards: [{ front: "Donaudampfschifffahrtsgesellschaft", back: "https://example.com/a/very/long/address/that/never/breaks/anywhere/at-all" }] } });
t = applyCommand(t, { op: "addSection", page: "home", type: "package-builder", settings: { items: [{ label: "Rechtsschutzversicherungsgesellschaften", note: "Donaudampfschifffahrtsgesellschaftskapitaensmuetze", price: 10, checked: true, required: false }], buttonUrl: "mailto:a@b.com?subject=Hi&body=Existing" } });
writeFileSync(`${out}/home.html`, renderPage(t, "home", { assetBase: "./" }));
const f = buildTheme(t, { minify: true }).files; writeFileSync(`${out}/css/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/js/main.js`, f.get("assets/js/main.js") as string);
