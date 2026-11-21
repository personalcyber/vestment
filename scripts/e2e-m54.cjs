// The footer sits at the bottom of the screen when a page has too little content to fill it, and follows the content when it has plenty.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m54-")); execFileSync("npx", ["tsx", "scripts/fixtures-m54.ts", dir], { stdio: "inherit" }); const b = await chromium.launch(); const errs = [];
  try {
    for (const [w, h] of [[1100, 900], [390, 800], [1400, 1300]]) {
      const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(); p.on("pageerror", (e) => errs.push(e.message));
      const m = (f) => p.evaluate(() => { const r = document.querySelector("footer").getBoundingClientRect(); return { bottom: Math.round(r.bottom), vh: innerHeight, sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
      for (const page of ["short", "empty"]) { await p.goto(`file://${dir}/${page}.html`); const r = await m(); assert(Math.abs(r.bottom - r.vh) <= 1 && r.sh <= r.vh + 1, `${page} page at ${w}x${h}: the footer ends at the bottom of the screen with nothing to scroll (${JSON.stringify(r)})`); }
      await p.goto(`file://${dir}/long.html`); const r = await m(); assert(r.sh > r.vh && Math.abs(r.bottom - r.sh) <= 1, `a long page at ${w}x${h}: the footer follows the content, with no extra gap (${r.bottom} / ${r.sh})`); assert(r.sw <= r.cw, "no sideways scroll");
    }
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M54 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M54 FAIL", e.message); process.exit(1); });
