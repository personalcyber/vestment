// Administration → Updates: compares the running commit with GitHub (a local stand-in), refuses without the host updater, queues a request, and follows the updater's progress. Spawns its own server and stand-in GitHub.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const http = require("node:http"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const CUR = "a".repeat(40), NEW = "b".repeat(40);
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m58-")); const upd = path.join(tmp, "update"); fs.mkdirSync(upd);
  const gh = http.createServer((req, res) => { res.setHeader("content-type", "application/json");
    if (req.url.endsWith("/commits/main")) return res.end(JSON.stringify({ sha: NEW, html_url: "https://github.com/x/y/commit/" + NEW, commit: { message: "Add the Updates tab", committer: { date: "2026-11-21T10:00:00Z" } } }));
    if (req.url.includes("/compare/")) return res.end(JSON.stringify({ status: "ahead", ahead_by: 2, commits: [{ sha: "1".repeat(40), commit: { message: "First change", author: { date: "2026-11-20T10:00:00Z" } } }, { sha: NEW, commit: { message: "Add the Updates tab", author: { date: "2026-11-21T10:00:00Z" } } }] }));
    res.statusCode = 404; res.end("{}"); }); await new Promise((r) => gh.listen(4959, "127.0.0.1", r));
  const app = "http://127.0.0.1:4859";
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: "4859", VESTMENT_DATA: path.join(tmp, "data"), VESTMENT_UPDATE_DIR: upd, VESTMENT_COMMIT: CUR, VESTMENT_VERSION: "0.1.0", VESTMENT_UPDATE_API: "http://127.0.0.1:4959" }, stdio: "ignore", detached: true });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const errs = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.click("button:has-text('Admin')"); await p.click("[role=tab]:has-text('Updates')"); await p.waitForSelector("text=An update is available");
    const txt = await p.locator(".admin").innerText();
    assert(txt.includes("aaaaaaa") && txt.includes("bbbbbbb") && txt.includes("2 new changes"), "shows the running commit, the newest commit and how many changes");
    await p.click("summary:has-text('What is new')"); assert((await p.locator(".admin ul").innerText()).includes("First change"), "lists what is new");
    assert(await p.locator("button:has-text('Update now')").isDisabled() && txt.includes("host updater is not running") && txt.includes("--enable-updater"), "without the host updater the button is off and the page says how to turn it on");
    fs.writeFileSync(path.join(upd, "watcher.json"), JSON.stringify({ at: new Date().toISOString(), commit: CUR }));
    await p.click("button:has-text('Check now')"); await p.waitForTimeout(500); await p.reload(); await p.click("button:has-text('Admin')"); await p.click("[role=tab]:has-text('Updates')"); await p.waitForSelector("text=An update is available");
    assert(await p.locator("button:has-text('Update now')").isEnabled(), "with the host updater checking in the button is on");
    await p.click("button:has-text('Update now')"); await p.waitForSelector("[role=alertdialog]"); await p.click("button:has-text('Yes, update')");
    try { await p.waitForSelector("text=Waiting for the host updater"); } catch { await p.waitForSelector("[role=alert]", { timeout: 2000 }); throw new Error("request failed: " + await p.locator("[role=alert]").innerText()); }
    const req = JSON.parse(fs.readFileSync(path.join(upd, "request.json"), "utf8")); assert(req.by === "owner" && /^[0-9a-f]{16}$/.test(req.id) && req.from === CUR, "a request file is queued for the host updater");
    assert(await p.locator("button:has-text('Update now')").isDisabled(), "the button stays off while an update is waiting");
    // play the host updater
    fs.rmSync(path.join(upd, "request.json")); fs.writeFileSync(path.join(upd, "status.json"), JSON.stringify({ id: req.id, state: "running", step: "Building", from: CUR, to: NEW, startedAt: new Date().toISOString(), message: "Building" })); fs.writeFileSync(path.join(upd, "update.log"), "Pulled aaaaaaa..bbbbbbb; building\n");
    await p.waitForSelector("text=Updating: Building", { timeout: 8000 }); assert(true, "follows the updater's progress");
    fs.writeFileSync(path.join(upd, "status.json"), JSON.stringify({ id: req.id, state: "done", step: "Done", from: CUR, to: NEW, startedAt: "2026-11-21T10:00:00Z", finishedAt: "2026-11-21T10:02:00Z", message: "Updated aaaaaaa to bbbbbbb" }));
    await p.waitForSelector("text=Done: Updated aaaaaaa to bbbbbbb", { timeout: 8000 }); assert(true, "shows the result when the updater finishes");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M58 PASS");
  } finally { await b.close(); gh.close(); try { process.kill(-srv.pid); } catch {} }
})().catch((e) => { console.error("E2E-M58 FAIL", e.message); process.exit(1); });
