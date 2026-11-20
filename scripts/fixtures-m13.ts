// Real theme output with a dropdown menu, for the browser check.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage, flattenMenu } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let t = createFromTemplate("blank", "M", "m");
t = applyCommand(t, { op: "setMenu", navigation: [{ label: "Home", url: "/" }, { label: "Products", url: "/p/" }, { label: "Plans", url: "/plans/", dropdown: true }, { label: "Docs", url: "/docs/", dropdown: true }, { label: "About", url: "/about/" }], secondary: [] });
t = applyCommand(t, { op: "updateSection", id: t.header.id, settings: { sticky: false, bg: "glass" } });
t = applyCommand(t, { op: "addSection", page: "home", type: "hero", settings: { title: "Hero", background: "image", bgImage: "https://x.test/fx/white.svg" } });
t = applyCommand(t, { op: "addSection", page: "home", type: "text", settings: { title: "Body", text: "Some text" } });
writeFileSync(`${out}/menu.html`, renderPage(t, "home", { assetBase: "/assets/" }));
const f = buildTheme(t).files; writeFileSync(`${out}/main.js`, f.get("assets/js/main.js") as string); writeFileSync(`${out}/screen.css`, f.get("assets/css/screen.css") as string);
console.log(JSON.stringify(flattenMenu(t.menu!.navigation)));
