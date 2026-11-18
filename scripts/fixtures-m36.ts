// A home page with the M3 batch-two sections, as the deployed (non-preview) theme renders them (for e2e-m36).
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createTheme("M36", "m36"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
const img = (n: number) => `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='600' height='${300 + n * 40}'><rect width='100%' height='100%' fill='hsl(${n * 60},60%,60%)'/></svg>`;
t = applyCommand(t, { op: "addSection", page: "home", type: "pricing-toggle", settings: {} });
t = applyCommand(t, { op: "addSection", page: "home", type: "code-tabs", settings: {} });
t = applyCommand(t, { op: "addSection", page: "home", type: "photo-masonry", settings: { items: [1, 2, 3].map((n) => ({ image: img(n), alt: "Photo " + n })) } });
t = applyCommand(t, { op: "addSection", page: "home", type: "logo-ticker", settings: {} });
t = applyCommand(t, { op: "addSection", page: "home", type: "spacer", settings: {} }); t = applyCommand(t, { op: "addSection", page: "home", type: "spacer", settings: {} });
t = applyCommand(t, { op: "addSection", page: "home", type: "sticky-cta", settings: { showAfter: 300 } });
const f = buildTheme(t).files; const g = (k: string) => [...f.entries()].filter(([n]) => n.endsWith(k)).map(([, v]) => v).join("\n");
const full = renderPage(t, "home", { files: f }); const tok = (full.match(/<style>[\s\S]*?<\/style>/g) ?? []).join("");
writeFileSync(`${out}/page.html`, `<!doctype html><meta charset="utf-8">` + tok + `<style>${g(".css")}</style><style>.gb-s-spacer{min-height:700px}</style>` + /<main[\s\S]*<\/main>/.exec(full)![0] + `<script>${g(".js")}</script>`);
