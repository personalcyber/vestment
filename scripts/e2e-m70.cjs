// Post with sidebar: the article's first line and the sidebar's first line start at the same top edge (light/dark, 3 widths, both sides).
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m70-"));
  fs.writeFileSync("scripts/_m70gen.ts", `import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
for (const side of ["right","left"]) { const d = process.argv[2]+"/"+side; mkdirSync(d+"/css",{recursive:true}); mkdirSync(d+"/js",{recursive:true});
 let t: any = createFromTemplate("blog","x","x"); const sb = t.pages.post.find((s:any)=>s.type==="post-sidebar");
 t = applyCommand(t,{op:"updateSection",id:sb.id,settings:{side,widgets:[{type:"toc"},{type:"about"},{type:"share",title:"Share"}]}} as any);
 writeFileSync(d+"/index.html", renderPage(t,"post",{assetBase:"./"})); const f = buildTheme(t,{minify:false}).files;
 writeFileSync(d+"/css/screen.css", f.get("assets/css/screen.css") as string); writeFileSync(d+"/js/main.js", f.get("assets/js/main.js") as string); }`);
  try { execFileSync("npx", ["tsx", "scripts/_m70gen.ts", dir], { stdio: "inherit" }); } finally { fs.unlinkSync("scripts/_m70gen.ts"); }
  const b = await chromium.launch(); let bad = 0;
  for (const side of ["right", "left"]) for (const w of [1440, 1000, 800]) for (const theme of ["light", "dark"]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: theme })).newPage(); await p.goto(`file://${dir}/${side}/index.html`); await p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme); await p.waitForTimeout(200);
    const r = await p.evaluate(() => { const l = document.querySelector(".gb-post-layout"), a = l.querySelector("article"), s = l.querySelector("aside"); const rg = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getClientRects()[0].top; };
      return { art: rg(a.firstElementChild), side: rg(s.querySelector(".gb-widget *")), stacked: s.getBoundingClientRect().top > a.getBoundingClientRect().top + 5 }; });
    if (!r.stacked) { const d = Math.abs(r.art - r.side); const ok = d <= 6; console.log(`${ok ? "ok" : "FAIL"} - ${side} ${w} ${theme}: article ${r.art.toFixed(1)} sidebar ${r.side.toFixed(1)} (diff ${d.toFixed(1)})`); if (!ok) bad++; } else console.log(`ok - ${side} ${w} ${theme}: stacked`);
    await p.close(); }
  await b.close(); if (bad) { console.error("E2E-M70 FAIL"); process.exit(1); } console.log("E2E-M70 PASS");
})();
