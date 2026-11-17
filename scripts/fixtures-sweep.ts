// One real page per section (light/dark capable), for the all-sections browser sweep (NFR-05/06).
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, PAGE_TYPES, registry, renderPage, TEMPLATES } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true }); const manifest: { type: string; page: string; scope: "main" | "body" }[] = [];
for (const def of registry.values()) {
  if (def.global) continue; const page = PAGE_TYPES.find((p) => def.pages.includes("*") || def.pages.includes(p as any)); if (!page) continue;
  const hasBg = "background" in (def.schema as any).shape;
  for (const bg of hasBg ? ["none", "surface", "brand", "gradient", "gradient-custom", "brand+contained", "none+contained"] : ["none"]) {
    let t = createFromTemplate("blank", "S", "s"); for (const s of [...t.pages[page]]) t = applyCommand(t, { op: "removeSection", page, id: s.id });
    t = applyCommand(t, { op: "addSection", page, type: def.type, settings: bg === "none" ? {} : bg.endsWith("+contained") ? { frame: "contained", ...(bg.startsWith("none") ? {} : { background: bg.split("+")[0] }) } : { background: bg } }); t = applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } });
    const f = buildTheme(t).files; const name = bg === "none" ? def.type : `${def.type}@${bg.replace("+", "-")}`; // the real build, as deployed
    writeFileSync(`${out}/${name}.html`, renderPage(t, page, { assetBase: "/assets/", files: f })); writeFileSync(`${out}/${name}.css`, f.get("assets/css/screen.css") as string); manifest.push({ type: name, page, scope: "main" });
  }
}
// every starter, every page, whole page (header and footer included)
for (const tpl of TEMPLATES) for (const page of PAGE_TYPES) {
  let t = createFromTemplate(tpl.id, "S", "s"); t = applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } });
  const f = buildTheme(t).files; const name = `starter:${tpl.id}:${page}`; const fn = name.replace(/:/g, "__");
  writeFileSync(`${out}/${fn}.html`, renderPage(t, page, { assetBase: "/assets/", files: f })); writeFileSync(`${out}/${fn}.css`, f.get("assets/css/screen.css") as string); manifest.push({ type: name, page, scope: "body" });
}

// header and footer layouts
for (const [h, f] of [["left", "simple"], ["center", "centered"], ["stacked", "columns"], ["center", "newsletter"], ["stacked", "newsletter"], ["left", "columns"]] as const) {
  let t = createFromTemplate("starter", "S", "s"); t = applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } });
  t = applyCommand(t, { op: "updateSection", id: t.header.id, settings: { layout: h } }); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings: { layout: f } });
  const files = buildTheme(t).files; const name = `chrome:${h}:${f}`; const fn = name.replace(/:/g, "__");
  writeFileSync(`${out}/${fn}.html`, renderPage(t, "home", { assetBase: "/assets/", files })); writeFileSync(`${out}/${fn}.css`, files.get("assets/css/screen.css") as string); manifest.push({ type: name, page: "home", scope: "body" });
}
// custom page templates with their own accent colour (light brand -> dark button text, dark brand -> white)
for (const brand of ["#fde047", "#1e3a8a", "#0f766e"]) {
  let t = createFromTemplate("starter", "S", "s"); t = applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } }); t = applyCommand(t, { op: "addTemplate", name: "Landing" });
  for (const type of ["hero", "cta", "features", "newsletter"]) t = applyCommand(t, { op: "addSection", page: "custom-landing", type, settings: {} }); t = applyCommand(t, { op: "setTemplateBrand", slug: "landing", brand });
  const files = buildTheme(t).files; const name = `template:${brand}`; const fn = name.replace(/:/g, "__");
  writeFileSync(`${out}/${fn}.html`, renderPage(t, "custom-landing", { assetBase: "/assets/", files })); writeFileSync(`${out}/${fn}.css`, files.get("assets/css/screen.css") as string); manifest.push({ type: name, page: "page", scope: "body" });
}
writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest)); console.log(manifest.length, "pages");
