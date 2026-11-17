// Self-contained: the deployed theme's script reports pictures/files that really 404 (HEAD-confirmed), once each, and nothing else.
const { chromium } = require("playwright"); const http = require("node:http"); const { execFileSync } = require("node:child_process");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
const js = execFileSync("npx", ["tsx", "-e", 'import("@ghost-editor/core").then((c)=>process.stdout.write(c.buildTheme(c.createTheme("R","r"),{formEndpoint:"http://127.0.0.1:4861"}).files.get("assets/js/main.js")))'], { encoding: "utf8", maxBuffer: 20e6 });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"); const reports = [];
const srv = http.createServer(async (req, res) => {
  const ch = []; for await (const c of req) ch.push(c); const u = req.url.split("?")[0];
  if (req.method === "POST" && u === "/e/missing") { reports.push(JSON.parse(Buffer.concat(ch).toString())); res.statusCode = 204; return res.end(); }
  if (u === "/post/") { res.setHeader("content-type", "text/html"); return res.end(`<!doctype html><meta name="gb-missing" content="http://127.0.0.1:4861/e/missing"><body><h1>Post</h1><img src="/content/images/gone.jpg"><img src="/content/images/gone.jpg"><img src="/ok.png"><img src="/broken-bytes.png"><img src="https://other.invalid/x.png"><script src="/assets/missing.js"></script><script>${js}</script></body>`); }
  if (u === "/ok.png") { res.setHeader("content-type", "image/png"); return res.end(PNG); }
  if (u === "/broken-bytes.png") { res.setHeader("content-type", "image/png"); return res.end("not a picture"); } // errors in the browser but is not a 404
  res.statusCode = 404; res.end("nf");
});
(async () => {
  await new Promise((r) => srv.listen(4861, "127.0.0.1", r)); const b = await chromium.launch(); const p = await (await b.newContext()).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); 
  try {
    await p.goto("http://127.0.0.1:4861/post/"); await p.waitForTimeout(1500);
    const paths = reports.map((r) => r.path).filter((x) => x !== "/favicon.ico").sort(); // some browsers also ask for /favicon.ico, which this test server does not have
    const statusKnown = await p.evaluate(() => performance.getEntriesByType("resource").some((e) => e.responseStatus === 404)); // WebKit does not report it, so a script that failed before ours ran cannot be seen there
    assert(JSON.stringify(paths) === JSON.stringify(statusKnown ? ["/assets/missing.js", "/content/images/gone.jpg"] : ["/content/images/gone.jpg"]), "only real 404s are reported, once each: " + JSON.stringify(paths));
    assert(reports.every((r) => r.kind === "asset" && r.page === "/post/"), "each report says it is a file and which page uses it");
    assert(errs.length === 0, "no script errors: " + JSON.stringify(errs));
    // a browser that does not report response status (Safari): fall back to a HEAD request for each failed picture, and still skip non-404 failures
    reports.length = 0; const c2 = await b.newContext(); await c2.addInitScript(() => { delete PerformanceResourceTiming.prototype.responseStatus; }); const p2 = await c2.newPage();
    await p2.goto("http://127.0.0.1:4861/post/"); await p2.waitForTimeout(1500); const fb = reports.map((r) => r.path);
    assert(fb.includes("/content/images/gone.jpg") && !fb.includes("/broken-bytes.png") && !fb.includes("/ok.png"), "the fallback reports the missing picture only: " + JSON.stringify(fb)); console.log("E2E-M32 PASS");
  } finally { await b.close(); srv.close(); }
})().catch((e) => { console.error("E2E-M32 FAIL", e.message); process.exit(1); });
