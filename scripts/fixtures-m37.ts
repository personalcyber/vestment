// Batch-four sections as deployed (non-preview) theme output (for e2e-m37).
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createTheme("M37", "m37"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
const img = (n: number) => `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='675'><rect width='100%' height='100%' fill='hsl(${n * 70},55%,60%)'/></svg>`;
t = applyCommand(t, { op: "addSection", page: "home", type: "promo-code", settings: {} });
t = applyCommand(t, { op: "addSection", page: "home", type: "image-carousel", settings: { items: [1, 2, 3].map((n) => ({ image: img(n), alt: "Slide " + n, caption: "Slide " + n })) } });
t = applyCommand(t, { op: "addSection", page: "home", type: "add-to-calendar", settings: {} });
const f = buildTheme(t).files; const g = (k: string) => [...f.entries()].filter(([n]) => n.endsWith(k)).map(([, v]) => v).join("\n");
const full = renderPage(t, "home", { files: f }); const tok = (full.match(/<style>[\s\S]*?<\/style>/g) ?? []).join("");
writeFileSync(`${out}/page.html`, `<!doctype html><meta charset="utf-8">` + tok + `<style>${g(".css")}</style>` + /<main[\s\S]*<\/main>/.exec(full)![0] + `<script>${g(".js")}</script>`);
