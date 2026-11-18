// The playful sections as deployed (non-preview) theme output (for e2e-m39).
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createTheme("M39", "m39"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
const add = (type: string, settings: object = {}) => { t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); };
const gap = () => add("spacer", { height: 400 });
add("hero-typewriter", { speed: "fast" }); add("flip-cards"); gap(); add("expanding-panels"); gap(); add("chat-thread"); gap(); add("ring-gauges"); gap(); add("scroll-reveal-text", { size: "xl" }); gap(); add("terminal", { speed: "fast" }); gap(); gap();
const f = buildTheme(t).files; const g = (k: string) => [...f.entries()].filter(([n]) => n.endsWith(k)).map(([, v]) => v).join("\n");
const full = renderPage(t, "home", { files: f }); const tok = (full.match(/<style>[\s\S]*?<\/style>/g) ?? []).join("");
writeFileSync(`${out}/page.html`, `<!doctype html><meta charset="utf-8">` + tok + `<style>${g(".css")}</style>` + /<main[\s\S]*<\/main>/.exec(full)![0] + `<script>${g(".js")}</script>`);
