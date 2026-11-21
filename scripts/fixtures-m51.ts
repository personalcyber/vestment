// Real theme output with a calculator, a quiz and image hotspots, for the browser check.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(`${out}/css`, { recursive: true }); mkdirSync(`${out}/js`, { recursive: true });
let t = createTheme("Tools", "tools");
for (const type of ["calculator", "quiz", "image-hotspots"]) t = applyCommand(t, { op: "addSection", page: "home", type, settings: {} });
t = applyCommand(t, { op: "addSection", page: "home", type: "image-hotspots", settings: { spots: [0, 30, 100].map((x, i) => ({ x, y: 40 + i * 20, title: `Edge ${x}`, text: "A note that is long enough to need a little room to wrap onto a second line.", url: "", urlLabel: "" })) } });
writeFileSync(`${out}/home.html`, renderPage(t, "home", { assetBase: "./" }));
const f = buildTheme(t, { minify: true }).files; writeFileSync(`${out}/css/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/js/main.js`, f.get("assets/js/main.js") as string);
