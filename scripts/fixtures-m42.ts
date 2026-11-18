// Dropdown menus as deployed theme output, with a Ghost-style flat menu that mixes >, |, » and - prefixes (for e2e-m42).
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const nav = ["Home", "Products", "> Plans", "| Docs", "-5% sale", "Company", "» Team", "About"].map((label, i) => ({ label, url: `/${i}/`, slug: `n${i}`, current: i === 0 }));
const variants: Record<string, Record<string, unknown>> = { base: {}, plain: { submenuStyle: "plain" }, accent: { submenuStyle: "accent", submenuWidth: "wide" }, chevron: { submenuIndicator: "chevron" }, none: { submenuIndicator: "none" }, fade: { submenuMotion: "fade" }, slide: { submenuMotion: "slide" } };
for (const [name, settings] of Object.entries(variants)) {
  let t: any = createFromTemplate("blank", "M", "m"); t = applyCommand(t, { op: "updateSection", id: t.header.id, settings: { showSignIn: false, ...settings } } as any);
  t = applyCommand(t, { op: "addSection", page: "home", type: "text", settings: { title: "Body", text: "Some text" } } as any);
  writeFileSync(`${out}/${name}.html`, renderPage(t, "home", { assetBase: "/assets/", data: { navigation: nav } as any }));
  if (name === "base") { const f = buildTheme(t).files; writeFileSync(`${out}/main.js`, f.get("assets/js/main.js") as string); writeFileSync(`${out}/screen.css`, f.get("assets/css/screen.css") as string); }
}
