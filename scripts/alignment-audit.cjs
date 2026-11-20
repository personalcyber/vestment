// Finds content that sits off-centre inside a container that is meant to be centred (text-align:center, or a flex row with justify-content:center).
// Same fixtures as the sweep:  npx tsx scripts/fixtures-sweep.ts <dir>  then  GB_SWEEP_DIR=<dir> node scripts/alignment-audit.cjs [types…]
// Exit 1 on any finding. Reports the section, the width, the container and how far (px) the content is from the middle.
const { chromium } = require("playwright"); const fs = require("node:fs");
const dir = process.env.GB_SWEEP_DIR || "/tmp/gb-sweep"; const only = process.argv.slice(2);
const manifest = JSON.parse(fs.readFileSync(`${dir}/manifest.json`, "utf8")).filter((m) => !only.length || only.some((o) => m.type === o || m.type.startsWith(o)));
const VIEWS = [["phone", 360, 740], ["tablet", 768, 1024], ["desktop", 1280, 800]];
const CHECK = () => {
  const out = []; const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 1 && r.height > 1 && cs.visibility !== "hidden" && cs.display !== "none" && cs.position !== "absolute" && cs.position !== "fixed"; };
  const name = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "");
  for (const p of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(p); if (cs.display === "none" || cs.display === "inline" || cs.display === "contents" || cs.display === "table-cell" || cs.display.includes("table")) continue; if (p.closest("[hidden],nav .gb-sub,.gb-marquee,[data-gb-marquee],svg,pre,table")) continue;
    if ((getComputedStyle(p, "::before").content !== "none" && getComputedStyle(p, "::before").content !== "normal") || (getComputedStyle(p, "::after").content !== "none" && getComputedStyle(p, "::after").content !== "normal")) continue;
    const flexRow = cs.display.includes("flex") && !cs.flexDirection.startsWith("column"); const gridy = cs.display.includes("grid");
    const centredText = cs.textAlign === "center"; const centredFlex = flexRow && (cs.justifyContent === "center" || cs.justifyContent === "space-around" || cs.justifyContent === "space-evenly");
    if (!(centredFlex || (centredText && !gridy && (flexRow || cs.display === "block" || cs.display === "flow-root" || cs.display === "inline-block")))) continue;
    // Only direct children that are controls or simple groups; a flex row is judged only when text-align says centre and it does not say otherwise itself.
    // every visible piece of content as line boxes: block children by their box, inline children and text by their line fragments
    const rects = []; const range = document.createRange();
    for (const n of p.childNodes) {
      if (n.nodeType === 3) { if (!n.textContent.trim()) continue; range.selectNodeContents(n); for (const r of range.getClientRects()) if (r.width > 1) rects.push(r); }
      else if (n.nodeType === 1 && vis(n)) { const d = getComputedStyle(n).display; if (d === "inline") { for (const r of n.getClientRects()) if (r.width > 1) rects.push(r); } else rects.push(n.getBoundingClientRect()); }
    }
    if (!rects.length) continue;
    // lines of a wrapped row are balanced by the browser per line: judge each line separately
    const lines = []; for (const r of rects) { let l = lines.find((x) => Math.min(x.bottom, r.bottom) - Math.max(x.top, r.top) > Math.min(x.bottom - x.top, r.height) * 0.5); if (!l) { l = { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; lines.push(l); } l.top = Math.min(l.top, r.top); l.bottom = Math.max(l.bottom, r.bottom); l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); }
    const pr = p.getBoundingClientRect(); const pl = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth), prr = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
    const cl = pr.left + pl, cr = pr.right - prr, cw = cr - cl; if (cw < 40) continue;
    for (const l of lines) {
      const w = l.right - l.left; if (w > cw * 0.92) continue; // fills the width: nothing to be off by
      const off = Math.round(((l.left - cl) - (cr - l.right)) / 2); // + : content sits right of centre
      if (Math.abs(off) > 6) { out.push({ el: name(p), off, w: Math.round(w), cw: Math.round(cw), text: (p.textContent || "").trim().replace(/\s+/g, " ").slice(0, 30) }); break; }
    }
  }
  return out;
};
(async () => {
  const b = await chromium.launch(); const findings = new Map(); const add = (k, m) => { if (!findings.has(k)) findings.set(k, new Set()); findings.get(k).add(m); };
  for (const [vname, w, h] of VIEWS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }); const pg = await ctx.newPage(); let cur = null;
    await pg.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/" && cur) return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/${cur.type.replace(/:/g, "__")}.html`, "utf8").replace(/<link[^>]*>/g, "<style>" + fs.readFileSync(`${dir}/${cur.type.replace(/:/g, "__")}.css`, "utf8") + "</style>") }); r.fulfill({ status: 404, body: "" }); });
    for (const m of manifest) { cur = m; try { await pg.goto("http://x.test/"); const res = await pg.evaluate(CHECK); for (const f of res.slice(0, 4)) add(m.type, `${vname}: ${f.el} “${f.text}” off by ${f.off}px (content ${f.w}px in ${f.cw}px)`); } catch (e) { add(m.type, `${vname}: audit error ${String(e).slice(0, 80)}`); } }
    await ctx.close();
  }
  await b.close(); const keys = [...findings.keys()].sort();
  for (const k of keys) { console.log(`\n${k}`); for (const m of [...findings.get(k)].slice(0, 6)) console.log("  - " + m); }
  console.log(`\nALIGNMENT ${keys.length ? "FINDINGS in " + keys.length + " of " + manifest.length + " sections" : "CLEAN (" + manifest.length + " sections × 3 sizes)"}`); process.exit(keys.length ? 1 : 0);
})();
