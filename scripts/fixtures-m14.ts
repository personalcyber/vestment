// All of the newest content sections on one page, for a browser check.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createFromTemplate("blank", "L", "l");
const add = (type: string, settings: Record<string, unknown> = {}) => { t = applyCommand(t, { op: "addSection", page: "home", type, settings }); };
add("quote"); add("callout", { kind: "warning" }); add("callout", { kind: "tip", title: "" }); add("cards"); add("divider", { style: "dots", label: "More" }); add("divider", { style: "wave" });
add("profile"); add("social-links"); add("checklist", { columns: 2 }); add("contact-info", { email: "hi@example.com", phone: "+1 555 0100" }); add("topics"); add("featured-post");
add("table", { title: "Shipping", header: "Region | Time | Cost", rows: ["EU | 2 days | Free", "US | 5 days | $5"] }); add("image", { image: "https://example.com/x.png", caption: "A caption" });
writeFileSync(`${out}/lib.html`, renderPage(t, "home", { assetBase: "/assets/" }));
const f = buildTheme(t).files; writeFileSync(`${out}/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/main.js`, f.get("assets/js/main.js") as string);

// second batch: home page extras, and a post page
let u = createFromTemplate("blank", "L2", "l2");
const add2 = (page: "home" | "post", type: string, settings: Record<string, unknown> = {}) => { u = applyCommand(u, { op: "addSection", page, type, settings }); };
add2("home", "columns"); add2("home", "rating"); add2("home", "offer"); add2("home", "authors-grid"); add2("home", "tagged-posts", { tag: "updates" });
const pc = u.pages.post.find((x) => x.type === "post-content"); if (!pc) add2("post", "post-content");
add2("post", "author-box"); add2("post", "post-nav"); add2("post", "related-posts"); add2("post", "comments");
writeFileSync(`${out}/lib2.html`, renderPage(u, "home", { assetBase: "/assets/" })); writeFileSync(`${out}/post.html`, renderPage(u, "post", { assetBase: "/assets/" }));
const f2 = buildTheme(u).files; writeFileSync(`${out}/screen2.css`, f2.get("assets/css/screen.css") as string);
