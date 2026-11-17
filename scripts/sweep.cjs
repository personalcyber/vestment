// Every section × phone/tablet/desktop × light/dark: horizontal overflow, text contrast (WCAG AA), small tap targets, empty sections.
// Usage: node scripts/sweep.cjs [section-type …]    Exit 1 on any finding (so it can gate a release).
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs");
const dir = "/tmp/claude-0/gb-sweep"; const n = execFileSync("npx", ["tsx", "scripts/fixtures-sweep.ts", dir]).toString().trim();
const only = process.argv.slice(2); const manifest = JSON.parse(fs.readFileSync(`${dir}/manifest.json`, "utf8")).filter((m) => !only.length || only.some((o) => m.type === o || m.type.startsWith(o)));
const VIEWS = [["phone", 360, 740], ["tablet", 768, 1024], ["desktop", 1280, 800]]; const SCHEMES = ["light", "dark"];
const MAIN = fs.existsSync(`${dir}/../gb-m8/main.js`) ? "" : "";
(async () => {
  const b = await chromium.launch(); const findings = new Map(); const add = (k, m) => { if (!findings.has(k)) findings.set(k, new Set()); findings.get(k).add(m); };
  const js = (() => { try { return execFileSync("npx", ["tsx", "-e", 'import("@ghost-editor/core").then(async (c)=>{const f=c.buildTheme(c.createFromTemplate("blank","S","s")).files;process.stdout.write(f.get("assets/js/main.js"))})']).toString(); } catch { return ""; } })();
  for (const [vname, w, h] of VIEWS) for (const scheme of SCHEMES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme }); const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    let cur = ""; await pg.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/${cur.replace(/:/g, "__")}.html`, "utf8") }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: fs.readFileSync(`${dir}/${cur.replace(/:/g, "__")}.css`, "utf8") }); if (u.pathname.endsWith("main.js")) return r.fulfill({ contentType: "text/javascript", body: js }); return r.fulfill({ status: 204 }); });
    for (const m of manifest) {
      cur = m.type; errs.length = 0; await pg.goto("http://x.test/"); await pg.waitForTimeout(60);
      const res = await pg.evaluate((scope) => {
        const out = { overflow: [], contrast: [], tap: [], empty: false, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
        const sec = scope === "body" ? document.body : document.querySelector(".gb-section"); if (!sec) { out.empty = true; return out; }
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", { willReadFrequently: true });
        const parse = (s) => { if (!s || s === "transparent") return null; const m = /^rgba?\(([^)]+)\)$/.exec(s); if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
          cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; }; // modern colour spaces (oklch, color-mix) come out as rgb
        const bgOf = (el) => { let a = [0, 0, 0, 0]; for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.backgroundImage && cs.backgroundImage !== "none") return null; const c = parse(cs.backgroundColor); if (c && c[3] > 0) { if (c[3] >= 0.99) return c; } } return parse(getComputedStyle(document.body).backgroundColor) || [255, 255, 255, 1]; };
        for (const el of sec.querySelectorAll("*")) {
          const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden" || el.closest("[hidden],.gb-sr")) continue; const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
          let scroll = false; for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === "auto" || o === "scroll" || o === "hidden") { scroll = true; break; } }
          if (!scroll && r.right > innerWidth + 1) out.overflow.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} → ${Math.round(r.right)}px`);
          const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
          if (own) { const fg = parse(cs.color), bg = bgOf(el); if (fg && bg && fg[3] > 0.5) { const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); const px = parseFloat(cs.fontSize); const large = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight) >= 700); if (ratio < (large ? 3 : 4.5)) out.contrast.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} "${el.textContent.trim().slice(0, 24)}" ${ratio.toFixed(2)}:1`); } }
          if ((el.tagName === "BUTTON" || el.tagName === "INPUT" || el.classList.contains("gb-btn")) && !el.closest(".gb-hp") && el.type !== "hidden" && el.type !== "checkbox" && (r.width < 24 || r.height < 24)) out.tap.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} ${Math.round(r.width)}×${Math.round(r.height)}`);
        }
        return out;
      }, m.scope);
      const key = m.type; const tag = `${vname}/${scheme}`;
      if (res.empty) add(key, `${tag}: no section rendered`); if (res.sw > res.cw) add(key, `${tag}: page scrolls sideways (${res.sw}>${res.cw})`);
      for (const o of [...new Set(res.overflow)].slice(0, 3)) add(key, `${tag}: overflows ${o}`); for (const c of [...new Set(res.contrast)].slice(0, 3)) add(key, `${tag}: low contrast ${c}`); for (const t of [...new Set(res.tap)].slice(0, 2)) add(key, `${tag}: small control ${t}`); for (const e of errs) add(key, `${tag}: script error ${e}`);
    }
    await ctx.close();
  }
  await b.close();
  const keys = [...findings.keys()].sort(); for (const k of keys) { console.log(`\n${k}`); for (const m of [...findings.get(k)].slice(0, 8)) console.log("  - " + m); }
  console.log(`\nSWEEP ${keys.length ? "FINDINGS in " + keys.length + " of " + manifest.length + " sections" : "CLEAN (" + manifest.length + " sections × 3 sizes × 2 colour schemes)"}`); process.exit(keys.length ? 1 : 0);
})();
