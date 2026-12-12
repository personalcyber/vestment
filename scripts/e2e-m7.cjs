// Self-contained browser test: forms + waitlist inside the preview, Forms & signups panel, CSV, spam guard, public-URL warning.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const { answer, autoAccept } = require("./ui-dialogs.cjs");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m7-")); const members = [];
  const ghost = http.createServer(async (req, res) => { const ch = []; for await (const c of req) ch.push(c); res.setHeader("content-type", "application/json");
    if (req.method === "POST" && req.url.includes("/members/")) members.push(JSON.parse(Buffer.concat(ch).toString()).members[0]); res.end("{}"); });
  await new Promise((r) => ghost.listen(0, "127.0.0.1", r)); const ghostUrl = `http://127.0.0.1:${ghost.address().port}`;
  const port = 4804; const base = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data"), VESTMENT_PUBLIC_URL: "" }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text())); await autoAccept(p);
  const prev = 'iframe[title="Preview"]';
  try {
    await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', ghostUrl); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    await p.click("button:has-text('New template')"); await p.click(".tpl:has-text('Blank')"); await p.fill('input[placeholder="Theme name"]', "Forms"); await p.selectOption('.modal select[aria-label="Site"]', { label: "Mock" }); await p.click(".modal button:is(.primary,.ui-btn--primary)"); await p.waitForSelector(prev);
    const fr = p.frameLocator(prev);
    for (const label of ["Waitlist", "Contact (form + details)"]) { await p.locator("details.add").evaluate((e) => { e.open = true; }); await p.dblclick(`.add button:has-text("${label}")`); await p.waitForTimeout(700); }
    // make the waitlist show its count (settings panel)
    await p.locator(".sections").nth(1).locator("> li", { hasText: "Waitlist" }).click(); await p.locator("label.check:has-text('Show Count') input").check().catch(async () => { await p.locator("label:has-text('Show Count') input").click(); }); await p.waitForTimeout(600);
    await fr.locator("form[data-waitlist]").waitFor(); assert((await fr.locator('form[data-waitlist] input[name="_hp"]').count()) === 1, "the waitlist form renders with a hidden spam trap");

    // a visitor joins the waitlist (JS in the preview posts to this editor)
    await fr.locator('form[data-waitlist] input[type=email]').fill("Visitor@Example.com"); await fr.locator('form[data-waitlist] button[type=submit]').click();
    await fr.locator(".gb-form-msg", { hasText: "You're on the list" }).waitFor(); assert((await fr.locator(".gb-form-msg").first().innerText()).includes("number 1"), "the visitor sees their place in line");
    assert(members.length === 1 && members[0].email === "visitor@example.com" && members[0].labels[0].name === "waitlist", "a Ghost member with the label was created");
    await p.waitForTimeout(300); await p.keyboard.press("Escape");
    // contact form
    const cf = fr.locator("form[data-gb-form]:not([data-waitlist])"); await cf.locator('input[name="name"]').fill("Grace"); await cf.locator('input[name="email"]').fill("grace@example.com"); await cf.locator('textarea[name="message"]').fill("Hi, love the site!"); await cf.locator("button[type=submit]").click();
    await fr.locator(".gb-form-msg", { hasText: "Thanks! Your message has been sent." }).waitFor(); assert((await cf.locator(".gb-field").first().isHidden()), "after sending, the fields give way to the thank-you message");
    // a bot fills the hidden field: looks successful but nothing is stored
    await fr.locator("body").evaluate(() => { const f = document.querySelector("form[data-waitlist]"); f.classList.remove("sent"); f.querySelectorAll(".gb-field,.gb-btn").forEach((e) => (e.style.display = "")); f.querySelector('input[name="_hp"]').value = "bot"; f.querySelector('input[type=email]').value = "bot@spam.example"; });
    await fr.locator('form[data-waitlist] button[type=submit]').click(); await fr.locator(".gb-form-msg", { hasText: "on the list" }).waitFor();

    // the owner's panel
    await p.click("button:has-text('Forms')"); await p.waitForSelector(".toolpanel li:has-text('waitlist')");
    assert((await p.locator(".toolpanel").getByText("1 signups").count()) === 1 && (await p.locator(".toolpanel").getByText("1 submissions").count()) === 1, "the panel counts real signups and messages only (the bot's was dropped)");
    assert(await p.locator('[role=alert]:has-text("VESTMENT_PUBLIC_URL")').count() === 1, "it warns that deployed forms need a public URL");
    await p.locator(".toolpanel li", { hasText: "waitlist" }).locator("button:has-text('View')").click(); await p.waitForSelector(".gb-sub");
    const row = await p.locator(".gb-sub tbody tr").first().innerText(); assert(/visitor@example\.com/i.test(row) && /Added to Ghost/.test(row) && /\b1\b/.test(row), "the signup row shows email, place and Ghost status: " + row.replace(/\s+/g, " "));
    const [dl] = await Promise.all([p.waitForEvent("download"), p.locator(".toolpanel li", { hasText: "waitlist" }).locator("a:has-text('CSV')").click()]);
    const csv = fs.readFileSync(await dl.path(), "utf8"); assert(/visitor@example\.com/i.test(csv) && /Position/.test(csv), "the CSV downloads with the signup");
    await p.locator("button[aria-label='Delete entry']").click(); await p.waitForSelector("text=Nothing yet."); await p.waitForSelector(".modal li:has-text('0 signups')"); assert(true, "deleting an entry updates the counts");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
    console.log("E2E-M7 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} ghost.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M7 FAIL", e.message); process.exit(1); });
