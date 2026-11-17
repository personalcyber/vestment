// The event / community / info sections and the new heroes, features, pricing, for a browser check.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const pad = (n: number) => String(n).padStart(2, "0"); const day = (offset: number) => { const d = new Date(Date.now() + offset * 86400000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const future = new Date(Date.now() + 3 * 86400000 + 2 * 3600000);
const build = (types: [string, Record<string, unknown>?][], page: "home" | "error" = "home") => {
  let t = createFromTemplate("blank", "N", "n");
  for (const [type, settings] of types) t = applyCommand(t, { op: "addSection", page, type, settings: settings ?? {} });
  return t;
};
const A = build([
  ["hero-image"], ["hero-minimal"], ["hero-search"],
  ["event-list", { items: [{ date: day(-10), title: "Long gone", time: "", place: "", url: "", tag: "" }, { date: day(5), title: "Soon", time: "7 pm", place: "Hall", url: "", tag: "Meetup" }] }],
  ["event-spotlight"], ["calendar-month", { year: 2027, month: 2, events: ["2027-02-14 | Valentine social", "2027-02-28 | Wrap party | /party/"] }],
  ["schedule"], ["countdown", { date: day(3), time: `${pad(future.getHours())}:${pad(future.getMinutes())}` }], ["speakers"], ["venue"], ["rsvp"],
  ["member-spotlight"], ["guidelines"], ["join-channels"], ["testimonial-wall"], ["contributors"], ["announcements"], ["volunteer-roles"],
  ["opening-hours"], ["directory"], ["glossary"], ["downloads"], ["quick-facts"], ["map"],
  ["feature-icons"], ["feature-alternating"], ["feature-bento"], ["ticket-tiers"], ["donation"], ["lead-magnet"],
]);
const E = build([["error-help"]], "error");
writeFileSync(`${out}/all.html`, renderPage(A, "home", { assetBase: "/assets/" })); writeFileSync(`${out}/err.html`, renderPage(E, "error", { assetBase: "/assets/" }));
const f = buildTheme(A).files; writeFileSync(`${out}/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/main.js`, f.get("assets/js/main.js") as string);
const g = buildTheme(E).files; writeFileSync(`${out}/screen-err.css`, g.get("assets/css/screen.css") as string);
