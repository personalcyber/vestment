// One real page per section (light/dark capable), for the all-sections browser sweep (NFR-05/06).
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, PAGE_TYPES, registry, renderPage, TEMPLATES } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true }); const manifest: { type: string; page: string; scope: "main" | "body" }[] = [];
for (const def of registry.values()) {
  if (def.global) continue; const page = PAGE_TYPES.find((p) => def.pages.includes("*") || def.pages.includes(p as any)); if (!page) continue;
  const hasBg = "background" in (def.schema as any).shape;
  for (const bg of hasBg ? ["none", "surface", "brand", "gradient", "gradient-custom", "image", "video", "cover", "brand+contained", "none+contained"] : ["none"]) {
    let t = createFromTemplate("blank", "S", "s"); for (const s of [...t.pages[page]]) t = applyCommand(t, { op: "removeSection", page, id: s.id });
    t = applyCommand(t, { op: "addSection", page, type: def.type, settings: bg === "none" ? {} : bg === "image" ? { background: "image", bgImage: "https://x.test/fx/white.svg" } : bg === "video" ? { background: "video", bgVideo: "https://x.test/fx/none.mp4", bgPoster: "https://x.test/fx/white.svg" } : bg.endsWith("+contained") ? { frame: "contained", ...(bg.startsWith("none") ? {} : { background: bg.split("+")[0] }) } : { background: bg } }); t = applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } });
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
// card pictures in every position, for every section that has the setting
const emit = (name: string, t: any, page: any, scope: "main" | "body") => { const files = buildTheme(t).files; const fn = name.replace(/:/g, "__"); writeFileSync(`${out}/${fn}.html`, renderPage(t, page, { assetBase: "/assets/", files })); writeFileSync(`${out}/${fn}.css`, files.get("assets/css/screen.css") as string); manifest.push({ type: name, page: page === "home" ? "home" : "page", scope }); };
const fresh = (page: any) => { let t = createFromTemplate("blank", "S", "s"); for (const s of [...t.pages[page]]) t = applyCommand(t, { op: "removeSection", page, id: s.id }); return applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } }); };
for (const def of registry.values()) {
  if (def.global || !("cardImage" in (def.schema as any).shape)) continue; const page = PAGE_TYPES.find((p) => def.pages.includes("*") || def.pages.includes(p as any)); if (!page) continue;
  for (const ci of ["top", "left", "right", "cover"]) { let t = fresh(page); t = applyCommand(t, { op: "addSection", page, type: def.type, settings: { cardImage: ci } }); emit(`${def.type}@card-${ci}`, t, page, "main"); }
}
// donations: every style on every background, with every optional part on (badge, goal, picture, note, monthly toggle), and on a light and a dark brand colour
for (const style of ["plain", "tidy", "card", "bold"]) for (const bg of ["none", "surface", "brand", "gradient", "gradient-custom", "image"]) for (const brand of ["#4f46e5", "#fde047", "#1e3a8a"]) {
  let t = fresh("home"); t = applyCommand(t, { op: "updateDesign", patch: { brand } });
  t = applyCommand(t, { op: "addSection", page: "home", type: "donation", settings: { style, suggested: 2, note: "Receipts provided. Secure checkout.", image: "https://x.test/fx/white.svg", goalTarget: 1000, goalRaised: 640, goalSupporters: 12, frequency: true, ...(bg === "none" ? {} : bg === "image" ? { background: "image", bgImage: "https://x.test/fx/white.svg" } : { background: bg }) } });
  emit(`donation@${style}-${bg}-${brand.slice(1)}`, t, "home", "main");
}
// social/share links: names, service logos, or both (sidebar share widget, Post content, author spotlight)
for (const style of ["icons", "both"]) {
  let t = fresh("post"); t = applyCommand(t, { op: "addSection", page: "post", type: "post-sidebar", settings: { widgets: [{ type: "share", title: "Share", linkStyle: style }] } }); emit(`post-sidebar@share-${style}`, t, "post", "main");
  t = fresh("post"); t = applyCommand(t, { op: "addSection", page: "post", type: "post-content", settings: { shareStyle: style } }); emit(`post-content@share-${style}`, t, "post", "main");
  t = fresh("home"); t = applyCommand(t, { op: "addSection", page: "home", type: "author-spotlight", settings: { linkStyle: style } }); emit(`author-spotlight@links-${style}`, t, "home", "main");
  t = fresh("home"); t = applyCommand(t, { op: "addSection", page: "home", type: "team", settings: { linkStyle: style, items: [{ name: "Alex Rivera", role: "Editor", x: "https://x.com/a", linkedin: "https://linkedin.com/in/a", website: "https://a.example", email: "a@a.example" }] } }); emit(`team@links-${style}`, t, "home", "main");
  t = fresh("home"); t = applyCommand(t, { op: "addSection", page: "home", type: "authors-grid", settings: { style: "profile", linkStyle: style } }); emit(`authors-grid@links-${style}`, t, "home", "main");
}
// share and author links: shape and size combinations with logos
for (const style of ["icons", "both"]) for (const shape of ["circle", "square"]) for (const size of ["small", "large"]) {
  let t = fresh("post"); t = applyCommand(t, { op: "addSection", page: "post", type: "post-content", settings: { shareStyle: style, shareShape: shape, shareSize: size } }); emit(`post-content@share-${style}-${shape}-${size}`, t, "post", "main");
  t = fresh("post"); t = applyCommand(t, { op: "addSection", page: "post", type: "post-sidebar", settings: { widgets: [{ type: "share", title: "Share", linkStyle: style, linkShape: shape, linkSize: size }] } }); emit(`post-sidebar@share-${style}-${shape}-${size}`, t, "post", "main");
  t = fresh("home"); t = applyCommand(t, { op: "addSection", page: "home", type: "author-spotlight", settings: { linkStyle: style, linkShape: shape, linkSize: size } }); emit(`author-spotlight@links-${style}-${shape}-${size}`, t, "home", "main");
}
// event list: every layout, date style and card style, with month headings, the next-event highlight, relative dates, buttons
for (const layout of ["list", "cards", "timeline", "table"]) for (const dateStyle of ["tile", "plain", "none"]) for (const cardStyle of ["bordered", "soft", "flat"]) {
  let t = fresh("home"); t = applyCommand(t, { op: "addSection", page: "home", type: "event-list", settings: { layout, dateStyle, cardStyle, groupBy: "month", highlightNext: true, showRelative: true, linkStyle: "button", columns: 3, items: [{ date: "2099-03-12", time: "7:00 pm", title: "Community meetup", place: "Town Hall", url: "/a/", tag: "Meetup" }, { date: "2099-03-20", time: "10:00 am", title: "Spring workshop", place: "Online", url: "", tag: "Workshop" }, { date: "2099-05-21", time: "6:30 pm", title: "Annual gathering with a rather long name to test wrapping", place: "The Old Mill", url: "/b/", tag: "" }] } } as any);
  emit(`event-list@${layout}-${dateStyle}-${cardStyle}`, t, "home", "main");
}
// hero layouts with a picture (the brightest possible one), and the carousel
for (const layout of ["background", "image-left", "image-right", "stacked"]) for (const overlay of ["light", "medium", "strong"]) { let t = fresh("home"); t = applyCommand(t, { op: "addSection", page: "home", type: "hero", settings: { layout, overlay, image: "https://x.test/fx/white.svg" } }); emit(`hero@layout-${layout}-${overlay}`, t, "home", "main"); }
// post header layouts (cover on the brightest possible picture is judged against its overlay)
for (const layout of ["classic", "image-top", "split", "split-left", "cover", "cover-center", "card", "tinted", "dark", "magazine", "framed", "minimal", "split-card"]) for (const align of ["left", "center"]) { let t = fresh("post"); t = applyCommand(t, { op: "addSection", page: "post", type: "post-header", settings: { layout, align, tagStyle: "pill", imageShape: "cinema", dek: true, byline: "avatar", titleSize: layout === "magazine" ? "large" : "small" } }); emit(`post-header@layout-${layout}-${align}`, t, "post", "main"); }
// editorial grid: every layout with each small-story style, the loudest options on
for (const layout of ["lead-left", "lead-right", "lead-top", "overlay"]) for (const sideStyle of ["thumbs", "numbered", "text", "cards"]) { let t = fresh("home"); t = applyCommand(t, { op: "addSection", page: "home", type: "editorial-grid", settings: { layout, sideStyle, leadShape: "portrait", leadSize: "xl", thumbShape: "round", thumbSize: "large", sideExcerpt: true, showAuthor: true, showReadingTime: true, rule: true, moreLabel: "All stories", title: "Top stories" } }); emit(`editorial-grid@${layout}-${sideStyle}`, t, "home", "main"); }
// footer: every background, in several layouts, with icons
for (const bg of ["page", "surface", "brand", "dark", "color", "gradient", "gradient-custom", "image", "video"]) for (const layout of ["brand", "simple", "columns", "newsletter", "minimal", "centered"]) {
  if (layout !== "brand" && !["dark", "image", "color", "gradient-custom"].includes(bg)) continue;
  let t = createFromTemplate("starter", "S", "s"); t = applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } });
  t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings: { layout, bg, bgColor: "#fde68a", bgImage: "https://x.test/fx/white.svg", bgVideo: "https://x.test/fx/none.mp4", bgPoster: "https://x.test/fx/white.svg", socialStyle: "both", socialShape: "circle", twitter: "https://x.com/a", github: "https://github.com/a", email: "hi@example.com", rss: true, backToTop: true, socialTitle: "Follow us" } });
  emit(`footer@${bg}-${layout}`, t, "home", "body");
}
// header and footer: every width, in the contained frame too
for (const width of ["narrow", "wide", "full"]) for (const frame of ["full", "contained"]) for (const bg of ["surface", "dark"]) { let t = createFromTemplate("starter", "S", "s"); t = applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } });
  t = applyCommand(t, { op: "updateSection", id: t.header.id, settings: { width, frame, bg: bg === "dark" ? "brand" : "surface", showSignIn: true } }); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings: { width, frame, bg } }); emit(`chrome@${width}-${frame}-${bg}`, t, "home", "body"); }
// header: backgrounds, overlay on a hero picture, announcement bar
for (const bg of ["solid", "surface", "brand", "glass", "transparent"]) for (const lightText of [false]) {
  if (bg !== "transparent" && lightText) continue; let t = createFromTemplate("starter", "S", "s"); t = applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } });
  t = applyCommand(t, { op: "updateSection", id: t.header.id, settings: { bg, lightText, overlay: bg === "transparent", shape: bg === "glass" ? "floating" : "bar", menuStyle: "pill", tagline: true, showSignIn: true, announcement: "Spring supper on Friday", announcementUrl: "/events/", announcementTone: bg === "brand" ? "dark" : "brand" } });
  emit(`header@${bg}${lightText ? "-light" : ""}`, t, "home", "body");
}
// custom page templates with their own accent colour (light brand -> dark button text, dark brand -> white)
for (const brand of ["#fde047", "#1e3a8a", "#0f766e"]) {
  let t = createFromTemplate("starter", "S", "s"); t = applyCommand(t, { op: "updateDesign", patch: { darkMode: "auto" } }); t = applyCommand(t, { op: "addTemplate", name: "Landing" });
  for (const type of ["hero", "cta", "features", "newsletter"]) t = applyCommand(t, { op: "addSection", page: "custom-landing", type, settings: {} }); t = applyCommand(t, { op: "setTemplateBrand", slug: "landing", brand });
  const files = buildTheme(t).files; const name = `template:${brand}`; const fn = name.replace(/:/g, "__");
  writeFileSync(`${out}/${fn}.html`, renderPage(t, "custom-landing", { assetBase: "/assets/", files })); writeFileSync(`${out}/${fn}.css`, files.get("assets/css/screen.css") as string); manifest.push({ type: name, page: "page", scope: "body" });
}
writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest)); console.log(manifest.length, "pages");
