// A sidebar with "Stay in view" on really stays in view: below a sticky header, and a sidebar taller than the screen scrolls until its bottom shows, then stays pinned.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m55-")); execFileSync("npx", ["tsx", "scripts/fixtures-m55.ts", dir], { stdio: "inherit" }); const b = await chromium.launch(); const errs = [];
  const open = async (name, vh) => { const p = await (await b.newContext({ viewport: { width: 1200, height: vh } })).newPage(); p.on("pageerror", (e) => errs.push(e.message)); await p.goto(`file://${dir}/${name}/index.html`); await p.waitForTimeout(250); return p; };
  // give the article room to scroll so the pin is visible
  const grow = (p, sel) => p.evaluate((s) => { const a = document.querySelector(s); for (let i = 0; i < 40; i++) { const x = document.createElement("p"); x.textContent = "Filler paragraph ".repeat(30); a.appendChild(x); } }, sel);
  const rect = (p) => p.evaluate(() => { const a = document.querySelector("aside"); const r = a.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), vh: innerHeight, hdr: Math.round(document.querySelector("header").getBoundingClientRect().bottom) }; });
  const at = async (p, y) => { await p.evaluate((v) => { const a = document.querySelector("aside"); scrollTo(0, a.parentElement.getBoundingClientRect().top + scrollY + v - 0); }, y); await p.waitForTimeout(120); return rect(p); };
  try {
    // 1. short sidebar sits below the sticky header, not under it
    let p = await open("short", 800); await grow(p, ".gb-post-layout article"); let r = await at(p, 600);
    assert(r.top >= r.hdr && r.top <= r.hdr + 40, `post sidebar pins just below the sticky header (top ${r.top}, header bottom ${r.hdr})`);
    // 2. tall sidebar in a short window: nothing lost, and still in view
    p = await open("tall", 600); await grow(p, ".gb-post-layout article"); r = await rect(p); assert(r.h > r.vh - 100, `the sidebar is taller than the window (${r.h} vs ${r.vh})`);
    r = await at(p, 1500); assert(r.bottom <= r.vh && r.bottom >= r.vh - 40, `a tall sidebar is pinned by its bottom edge (bottom ${r.bottom} of ${r.vh})`);
    r = await at(p, 1600); assert(r.bottom <= r.vh && r.bottom >= r.vh - 40, `it stays pinned further down the article (bottom ${r.bottom})`);
    // 3. feed + sidebar
    p = await open("feed", 800); await grow(p, ".gb-pe-main"); r = await at(p, 300);
    assert(r.top >= r.hdr && r.top <= r.hdr + 40, `feed sidebar pins below the sticky header (top ${r.top}, header bottom ${r.hdr})`);
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M55 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M55 FAIL", e.message); process.exit(1); });
