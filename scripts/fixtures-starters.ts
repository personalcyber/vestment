// Real theme output for every starter (home, post and custom pages), for the visual review.
import { writeFileSync, mkdirSync } from "node:fs";
import { buildTheme, createFromTemplate, renderPage, templateInfos } from "@ghost-editor/core";
const out = process.argv[2];
for (const { id } of templateInfos()) {
  const dir = `${out}/${id}`; mkdirSync(`${dir}/css`, { recursive: true }); mkdirSync(`${dir}/js`, { recursive: true });
  const t = createFromTemplate(id, id, id); const f = buildTheme(t).files;
  writeFileSync(`${dir}/css/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${dir}/js/main.js`, f.get("assets/js/main.js") as string);
  for (const p of Object.keys(t.pages).filter((k) => k === "home" || k === "post" || k.startsWith("custom-"))) writeFileSync(`${dir}/${p}.html`, renderPage(t, p as any, { assetBase: "./" }));
}
