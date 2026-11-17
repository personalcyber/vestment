// Every section × phone/tablet/desktop × light/dark: horizontal overflow, text contrast (WCAG AA), small tap targets, empty sections.
// Usage: node scripts/sweep.cjs [section-type …]    Exit 1 on any finding (so it can gate a release).
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs");
const dir = process.env.GB_SWEEP_DIR || "/tmp/claude-0/gb-sweep"; const PAGE_CHECK_BODY = JSON.parse(execFileSync("npx", ["tsx", "-e", 'import("@ghost-editor/core").then((c)=>process.stdout.write(JSON.stringify(c.PAGE_CHECK_BODY)))']).toString()); const n = execFileSync("npx", ["tsx", "scripts/fixtures-sweep.ts", dir]).toString().trim();
const only = process.argv.slice(2); const manifest = JSON.parse(fs.readFileSync(`${dir}/manifest.json`, "utf8")).filter((m) => !only.length || only.some((o) => m.type === o || m.type.startsWith(o)));
const VIEWS = [["phone", 360, 740], ["tablet", 768, 1024], ["desktop", 1280, 800]]; const SCHEMES = ["light", "dark"];
const MAIN = fs.existsSync(`${dir}/../gb-m8/main.js`) ? "" : "";
(async () => {
  const b = await chromium.launch(); const findings = new Map(); const add = (k, m) => { if (!findings.has(k)) findings.set(k, new Set()); findings.get(k).add(m); };
  const js = (() => { try { return execFileSync("npx", ["tsx", "-e", 'import("@ghost-editor/core").then(async (c)=>{const f=c.buildTheme(c.createFromTemplate("blank","S","s")).files;process.stdout.write(f.get("assets/js/main.js"))})']).toString(); } catch { return ""; } })();
  for (const [vname, w, h] of VIEWS) for (const scheme of SCHEMES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme }); const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    let cur = ""; await pg.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/${cur.replace(/:/g, "__")}.html`, "utf8") }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: fs.readFileSync(`${dir}/${cur.replace(/:/g, "__")}.css`, "utf8") }); if (u.pathname.endsWith("main.js")) return r.fulfill({ contentType: "text/javascript", body: js }); if (u.pathname.startsWith("/fx/")) return r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="${u.pathname.includes("white") ? "#ffffff" : "#6b7280"}"/></svg>` }); return r.fulfill({ status: 204 }); });
    for (const m of manifest) {
      cur = m.type; errs.length = 0; await pg.goto("http://x.test/"); await pg.waitForTimeout(60);
      const res = await pg.evaluate(([body, scope]) => { const sec = scope === "body" ? document.body : document.querySelector(".gb-section"); if (!sec) return { empty: true, findings: [], sideways: false }; return new Function("scope", "win", body)(sec, window); }, [PAGE_CHECK_BODY, m.scope]);
      const key = m.type; const tag = `${vname}/${scheme}`;
      if (res.empty) add(key, `${tag}: no section rendered`); if (res.sideways) add(key, `${tag}: page scrolls sideways (${res.scrollWidth}>${res.clientWidth})`);
      for (const f of res.findings.slice(0, 6)) add(key, `${tag}: ${f.kind}: ${f.message}`); for (const e of errs) add(key, `${tag}: script error ${e}`);
    }
    await ctx.close();
  }
  await b.close();
  const keys = [...findings.keys()].sort(); for (const k of keys) { console.log(`\n${k}`); for (const m of [...findings.get(k)].slice(0, 8)) console.log("  - " + m); }
  console.log(`\nSWEEP ${keys.length ? "FINDINGS in " + keys.length + " of " + manifest.length + " sections" : "CLEAN (" + manifest.length + " sections × 3 sizes × 2 colour schemes)"}`); process.exit(keys.length ? 1 : 0);
})();
