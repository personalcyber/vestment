// Real theme output for the "stay in view" sidebar check: a post sidebar (short and tall) and a posts + sidebar feed, each under a sticky header.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2];
const make = (name: string, page: string, type: string, settings: any) => {
  const d = `${out}/${name}`; mkdirSync(`${d}/css`, { recursive: true }); mkdirSync(`${d}/js`, { recursive: true });
  let t = createFromTemplate("blank", name, name); t = applyCommand(t, { op: "addSection", page, type, settings } as any);
  writeFileSync(`${d}/index.html`, renderPage(t, page, { assetBase: "./" }));
  const f = buildTheme(t, { minify: true }).files; writeFileSync(`${d}/css/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${d}/js/main.js`, f.get("assets/js/main.js") as string);
};
const W = (n: number) => Array.from({ length: n }, (_, i) => ({ type: i % 2 ? "note" : "recent", text: "A note about this site and what we write here.", title: `Widget ${i}` }));
make("short", "post", "post-sidebar", { sticky: true, widgets: [{ type: "about" }, { type: "tags" }] });
make("tall", "post", "post-sidebar", { sticky: true, widgets: W(4), progressBar: false });
make("feed", "home", "feed-events-aside", { sticky: true });
