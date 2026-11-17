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
