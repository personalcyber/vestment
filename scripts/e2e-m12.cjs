// Custom fonts: an uploaded font file is shipped in the theme and really renders in a browser.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const http = require("node:http"); const fs = require("node:fs"); const path = require("node:path");
const dir = require("node:path").join(require("node:os").tmpdir(), "gb-m12"); // any TrueType font will do; GB_TTF overrides
const ttf = [process.env.GB_TTF, "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "/usr/share/fonts/truetype/freefont/FreeSerifBold.ttf"].find((f) => f && fs.existsSync(f)) || (() => { throw new Error("no .ttf font found: set GB_TTF"); })();
execFileSync("npx", ["tsx", "scripts/fixtures-m12.ts", dir, ttf], { stdio: "inherit" });
const srv = http.createServer((q, r) => { const p = path.join(dir, q.url === "/" ? "page.html" : q.url.split("?")[0]); if (!fs.existsSync(p) || !fs.statSync(p).isFile()) { r.statusCode = 404; return r.end(); } r.setHeader("content-type", p.endsWith(".css") ? "text/css" : p.endsWith(".ttf") ? "font/ttf" : "text/html"); r.end(fs.readFileSync(p)); });
(async () => {
  await new Promise((r) => srv.listen(0, r)); const port = srv.address().port; const fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
  const b = await chromium.launch(); const pg = await b.newPage(); const font404 = []; pg.on("response", (r) => { if (r.url().includes("/fonts/") && r.status() >= 400) font404.push(r.url()); });
  await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  const css = fs.readFileSync(path.join(dir, "assets/css/screen.css"), "utf8"); ok(/@font-face\{font-family:"Upload Face"/.test(css), "no @font-face in screen.css");
  ok(fs.existsSync(path.join(dir, "assets/fonts/" + "b".repeat(32) + ".ttf")), "font file not shipped in theme");
  await pg.evaluate(() => document.fonts.ready);
  const r = await pg.evaluate(() => ({ loaded: [...document.fonts].some((f) => f.family.replace(/"/g, "") === "Upload Face" && f.status === "loaded"), fam: getComputedStyle(document.querySelector(".gb-title")).fontFamily }));
  ok(r.loaded, "uploaded font did not load"); ok(/Upload Face/.test(r.fam), "heading does not use the font: " + r.fam); ok(font404.length === 0, "font 404: " + font404);
  await b.close(); srv.close(); console.log(fails.length ? "E2E-M12 FAIL " + fails.join("; ") : "E2E-M12 PASS"); process.exit(fails.length ? 1 : 0);
})();
