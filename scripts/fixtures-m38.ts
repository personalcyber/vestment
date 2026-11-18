// Home-page effect sections as deployed (non-preview) theme output (for e2e-m38).
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createTheme("M38", "m38"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
for (const type of ["hero-marquee", "hero-spotlight", "count-up"]) t = applyCommand(t, { op: "addSection", page: "home", type, settings: {} });
const f = buildTheme(t).files; const g = (k: string) => [...f.entries()].filter(([n]) => n.endsWith(k)).map(([, v]) => v).join("\n");
const full = renderPage(t, "home", { files: f }); const tok = (full.match(/<style>[\s\S]*?<\/style>/g) ?? []).join("");
writeFileSync(`${out}/page.html`, `<!doctype html><meta charset="utf-8">` + tok + `<style>${g(".css")}</style>` + /<main[\s\S]*<\/main>/.exec(full)![0] + `<script>${g(".js")}</script>`);
