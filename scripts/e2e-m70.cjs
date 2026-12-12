// Post with sidebar: the article's first line and the sidebar's first line start at the same top edge, and the sidebar still sticks when scrolled
// (frame full and contained, both sides, 3 widths, light/dark, a long post, space above 0).
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m70-"));
  fs.writeFileSync("scripts/_m70gen.ts", `import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "@ghost-editor/core";
for (const frame of ["full","contained"]) for (const side of ["right","left"]) { const d = process.argv[2]+"/"+frame+"-"+side; mkdirSync(d+"/css",{recursive:true}); mkdirSync(d+"/js",{recursive:true});
 let t: any = createFromTemplate("blog","x","x"); const sb = t.pages.post.find((s:any)=>s.type==="post-sidebar");
 t = applyCommand(t,{op:"updateSection",id:sb.id,settings:{side,frame,spaceAbove:0,widgets:[{type:"toc"},{type:"about"},{type:"share",title:"Share"}]}} as any);
 const html = renderPage(t,"post",{assetBase:"./"}).replace("<p>This is sample content for the preview.</p>","<p>This is sample content for the preview.</p>"+"<p>Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p>".repeat(80));
 writeFileSync(d+"/index.html", html); const f = buildTheme(t,{minify:false}).files;
 writeFileSync(d+"/css/screen.css", f.get("assets/css/screen.css") as string); writeFileSync(d+"/js/main.js", f.get("assets/js/main.js") as string); }`);
  try { execFileSync("npx", ["tsx", "scripts/_m70gen.ts", dir], { stdio: "inherit" }); } finally { fs.unlinkSync("scripts/_m70gen.ts"); }
  const b = await chromium.launch(); let bad = 0; const log = (ok, m) => { console.log((ok ? "ok" : "FAIL") + " - " + m); if (!ok) bad++; };
  for (const frame of ["full", "contained"]) for (const side of ["right", "left"]) for (const w of [1440, 1000, 800]) for (const theme of ["light", "dark"]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: theme })).newPage(); await p.goto(`file://${dir}/${frame}-${side}/index.html`); await p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme); await p.waitForTimeout(200);
    const r = await p.evaluate(() => { const l = document.querySelector(".gb-post-layout"), a = l.querySelector("article"), s = l.querySelector("aside"); const rg = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getClientRects()[0].top; };
      return { art: rg(a.firstElementChild), side: rg(s.querySelector(".gb-widget *")), stacked: Math.abs(s.getBoundingClientRect().left - a.getBoundingClientRect().left) < 5 }; });
    const tag = `${frame} ${side} ${w} ${theme}`;
    if (r.stacked) log(true, `${tag}: stacked`);
    else {
      const d = Math.abs(r.art - r.side); log(d <= 6, `${tag}: article ${r.art.toFixed(1)} sidebar ${r.side.toFixed(1)} (diff ${d.toFixed(1)})`);
      // scrolled well into the article, the sidebar is pinned near the top of the window, not left behind
      await p.evaluate(() => scrollTo(0, document.querySelector(".gb-post-layout").getBoundingClientRect().top + scrollY + 600)); await p.waitForTimeout(200);
      const top = await p.evaluate(() => document.querySelector("aside.gb-sidebar").getBoundingClientRect().top); log(top >= 0 && top < 200, `${tag}: sidebar pinned after scrolling (top ${top.toFixed(0)})`);
    }
    await p.close(); }
  await b.close(); if (bad) { console.error("E2E-M70 FAIL"); process.exit(1); } console.log("E2E-M70 PASS");
})();
