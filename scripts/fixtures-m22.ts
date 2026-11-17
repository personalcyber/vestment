// Theme output with the cookie banner on, for the browser check.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createFromTemplate("blank", "N", "n");
t = applyCommand(t, { op: "addSection", page: "home", type: "text", settings: { title: "Hello", text: "Body" } });
t = applyCommand(t, { op: "updateDesign", patch: { consent: { enabled: true, policyLabel: "Privacy", policyUrl: "/privacy/" }, footCode: '<script type="text/plain" data-gb-consent="analytics">window.__ran=(window.__ran||0)+1;</script><script>window.__plain=(window.__plain||0)+1;</script>' } });
const f = buildTheme(t).files; // the real (non-preview) build, as deployed
writeFileSync(`${out}/home.html`, renderPage(t, "home", { assetBase: "/assets/", files: f })); writeFileSync(`${out}/screen.css`, f.get("assets/css/screen.css") as string); writeFileSync(`${out}/main.js`, f.get("assets/js/main.js") as string);
