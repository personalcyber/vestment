// Commerce, portfolio, docs, media and the newest hero/CTA sections for a browser check.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createFromTemplate("blank", "N", "n");
const add = (type: string, settings: Record<string, unknown> = {}) => { t = applyCommand(t, { op: "addSection", page: "home", type, settings }); };
for (const x of ["hero-newsletter", "hero-stats", "hero-video"]) add(x, x === "hero-video" ? { videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } : {});
for (const x of ["product-grid", "product-feature", "trust-badges", "reviews", "category-tiles", "price-list"]) add(x);
add("booking", { bookingUrl: "https://calendly.com/example/intro", embed: true });
for (const x of ["project-grid", "case-study", "skills", "experience", "services-list", "project-meta", "awards"]) add(x);
for (const x of ["doc-index", "how-to", "changelog", "code-snippet", "status", "faq-groups"]) add(x);
add("how-to", { steps: [{ title: "Install", text: "Run:", code: "npm install thing" }] });
add("audio-player", { src: "https://example.com/a.mp3", caption: "Episode one" }); add("podcast-episodes", { items: [{ title: "Pilot", date: "2027-02-10", duration: "20 min", text: "", src: "https://example.com/p.mp3", notesUrl: "/notes/" }] });
for (const x of ["press-mentions", "values", "job-list", "cta-bar", "cta-image"]) add(x);
writeFileSync(`${out}/all.html`, renderPage(t, "home", { assetBase: "/assets/" }));
const f = buildTheme(t).files; writeFileSync(`${out}/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/main.js`, f.get("assets/js/main.js") as string);
console.log(t.pages.home.length, "sections");
