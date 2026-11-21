// Move an install: export a bundle from one editor in the UI, then restore it into a fresh editor from its setup screen and sign in. Spawns two servers.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const PW = "correct horse battery", PASS = "a long shared passphrase";
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m57-")); const servers = []; const start = async (port, name) => {
    const s = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, name) }, stdio: "ignore", detached: true }); servers.push(s);
    for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); } return `http://127.0.0.1:${port}`;
  };
  const A = await start(4857, "a"), B = await start(4858, "b"); const b = await chromium.launch(); const errs = [];
  try {
    const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1200, height: 900 } }); const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(A); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", PW); await p.click("text=Create account"); await p.click("text=I've saved it");
    const H = { "x-gb-csrf": "1", "content-type": "application/json" };
    await p.request.post(`${A}/api/themes`, { headers: H, data: { name: "Moved theme", template: "blank" } });
    await p.reload(); await p.click("button:has-text('Admin')"); await p.click("[role=tab]:has-text('Move install')");
    assert(await p.locator("text=Passkeys are not moved").count() === 1, "the export form explains what is left behind");
    await p.fill("label:has-text('Passphrase') input >> nth=0", "short"); assert(await p.locator("button:has-text('Download bundle')").isDisabled(), "a short passphrase blocks the download");
    await p.fill("label:has-text('Passphrase') input >> nth=0", PASS); await p.fill("label:has-text('Repeat passphrase') input", PASS);
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("button:has-text('Download bundle')")]);
    const file = path.join(tmp, dl.suggestedFilename()); await dl.saveAs(file); assert(/\.vestment-bundle$/.test(file) && fs.statSync(file).size > 100, "a .vestment-bundle file is downloaded");
    assert(fs.readFileSync(file).subarray(0, 5).toString() === "VSTB1" && !fs.readFileSync(file).includes("Moved theme"), "the file is sealed (no readable names inside)");
    await p.waitForSelector("text=Bundle downloaded");
    // the fresh install restores it from its setup screen
    const q = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); q.on("pageerror", (e) => errs.push(e.message));
    await q.goto(B); await q.click("text=Restore a migration bundle"); await q.setInputFiles("input[type=file]", file);
    await q.fill("label:has-text('Passphrase') input", "the wrong passphrase"); await q.click("button:has-text('Preview import')"); await q.waitForSelector("[role=alert]");
    assert((await q.locator("[role=alert]").innerText()).includes("Wrong passphrase"), "a wrong passphrase is refused with a clear message");
    await q.fill("label:has-text('Passphrase') input", PASS); await q.click("button:has-text('Preview import')"); await q.waitForSelector("text=Preview, nothing changed yet");
    assert((await q.locator("[role=status]").innerText()).includes("1 users"), "the preview lists what will be imported");
    assert((await (await fetch(B + "/api/auth/status")).json()).setupRequired === true, "a preview changes nothing");
    await q.click("button:has-text('Import now')"); await q.waitForSelector("text=Sign in with the owner account");
    assert((await (await fetch(B + "/api/auth/status")).json()).setupRequired === false, "the import created the accounts");
    await q.waitForSelector("button:has-text('Sign in')", { timeout: 8000 }); await q.fill('input[autocomplete="username"]', "owner"); await q.fill("input[type=password]", PW); await q.click("button:has-text('Sign in')");
    await q.waitForSelector("text=Moved theme", { timeout: 10000 }); assert(true, "the owner signs in on the new install with the old password and sees the moved theme");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M57 PASS");
  } finally { await b.close(); for (const s of servers) { try { process.kill(-s.pid); } catch {} } }
})().catch((e) => { console.error("E2E-M57 FAIL", e.message); process.exit(1); });
