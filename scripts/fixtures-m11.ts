// Real theme output for the browser test of post sidebars / TOC and section sizing.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage, sampleData } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });

const para = "<p>" + "Gardens reward patience. Water deeply, mulch well, and observe what the plants tell you. ".repeat(6) + "</p>";
const headings = ["Getting started", "Choosing a site", "Soil basics", "Watering", "Watering", "Pests", "Harvest", "Storage", "Seeds", "Composting", "Tools", "Winter care", "Planning ahead", "Final thoughts"];
const body = headings.map((h, i) => `<h2>${h}</h2>${para}${para}${i % 3 === 0 ? `<h3>A closer look at ${h.toLowerCase()}</h3>${para}` : ""}`).join("");
const data = (() => { const d = sampleData(); d.posts[0] = { ...d.posts[0], html: body }; return d; })();

const post = (settings: Record<string, unknown>, extraDesign: Record<string, unknown> = {}) => {
  let t = createFromTemplate("blank", "F", "f"); const pc = t.pages.post.find((s) => s.type === "post-content")!;
  t = applyCommand(t, { op: "removeSection", page: "post", id: pc.id }); t = applyCommand(t, { op: "addSection", page: "post", type: "post-sidebar", settings });
  if (Object.keys(extraDesign).length) t = applyCommand(t, { op: "updateDesign", patch: extraDesign });
  return t;
};
const W = [{ type: "about" }, { type: "toc" }, { type: "recent", title: "Recent posts" }, { type: "topics", title: "Topics" }, { type: "subscribe", title: "Join", text: "Weekly", label: "Subscribe" }, { type: "share", title: "Share" }];
const SMALL = [{ type: "toc" }, { type: "share", title: "Share" }]; // fits on a screen, so it can stay pinned
const pages: Record<string, any> = {
  "sb-right": post({ widgets: SMALL, progressBar: false }), "sb-tall": post({ widgets: W, progressBar: false }), "sb-left": post({ widgets: W, side: "left", sticky: false, phone: "hide", tocPhone: "hide", progressBar: false }),
  "sb-open": post({ widgets: W, tocPhone: "open", progressBar: false }), "sb-fold": post({ widgets: W, tocPhone: "fold", progressBar: false }),
};
for (const [name, t] of Object.entries(pages)) writeFileSync(`${out}/${name}.html`, renderPage(t, "post", { data, assetBase: "/assets/" }));

// sizing page: several hero-less text sections with different settings
let s = createFromTemplate("blank", "S", "s");
const add = (settings: Record<string, unknown>) => { s = applyCommand(s, { op: "addSection", page: "home", type: "text", settings: { title: "Title", text: "Short body text.", ...settings } }); return s.pages.home.at(-1)!.id; };
const ids = { auto: add({}), medium: add({ minHeight: "medium" }), full: add({ minHeight: "full" }), mid: add({ minHeight: "large", valign: "middle" }), bottom: add({ minHeight: "large", valign: "bottom" }), phonePad: add({ paddingTop: 100, paddingBottom: 100, phonePaddingTop: 12, phonePaddingBottom: 6 }), phoneSmall: add({ phoneText: "small" }), phoneLarge: add({ phoneText: "large" }), plain: add({}) };
writeFileSync(`${out}/sizing.html`, renderPage(s, "home", { assetBase: "/assets/" }));
writeFileSync(`${out}/ids.json`, JSON.stringify(ids));
const files = buildTheme(post({ widgets: W })).files;
// one stylesheet that contains the sidebar AND text-section styles
let css = files.get("assets/css/screen.css") as string; const both = buildTheme(applyCommand(post({ widgets: W }), { op: "addSection", page: "home", type: "text" })).files;
writeFileSync(`${out}/screen.css`, both.get("assets/css/screen.css") as string); writeFileSync(`${out}/main.js`, both.get("assets/js/main.js") as string);
void css; console.log("fixtures ok");
