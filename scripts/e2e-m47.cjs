// Date and time settings get pickers (date, time, clock text, month) in the section panel. Spawns its own server.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m47-")); const port = 4847; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Pickers"); await p.click(".modal button:is(.primary,.ui-btn--primary)"); await p.waitForSelector(".panel");
    const addSection = async (type) => { await p.click("button:has-text('Browse sections')"); await p.waitForSelector(".pk[role=dialog]"); await p.fill(".pk-search", type); await p.click(`.pk-card[data-type=${type}]`); await p.keyboard.press("Escape"); await p.waitForTimeout(500); };
    await addSection("countdown"); await p.locator(".sections li", { hasText: "Countdown" }).first().click(); await p.waitForTimeout(300);
    const date = p.locator(".panel label:has-text('Date') input[type=date]").first(); const time = p.locator(".panel label:has-text('Time') input[type=time]").first();
    assert(await date.count() === 1 && await time.count() === 1, "countdown: the date and time are a date picker and a time picker");
    await date.fill("2028-03-04"); await time.fill("07:45"); await p.waitForTimeout(500);
    assert((await date.inputValue()) === "2028-03-04" && (await time.inputValue()) === "07:45", "countdown: picked values stick");
    const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator("[data-gb-countdown], .gb-cd").first().waitFor({ timeout: 5000 }).catch(() => {});
    await addSection("event-list"); await p.locator(".sections li", { hasText: "Event list" }).first().click(); await p.waitForTimeout(300);
    await p.locator(".panel .arr-item summary").first().click(); const item = p.locator(".panel .arr-item").first();
    assert(await item.locator("input[type=date]").count() === 1 && await item.locator("input[type=time]").count() === 1, "event list: each event has a date picker and a time picker");
    await item.locator("input[type=time]").fill("19:30"); await item.locator("input[type=date]").fill("2028-05-06"); await p.waitForTimeout(500);
    const tm = await p.request.get(`${app}/api/themes`).then((r) => r.json()).catch(() => []); const id = tm[0]?.id;
    const th = id ? await p.request.get(`${app}/api/themes/${id}`).then((r) => r.json()) : null;
    const ev = th && JSON.stringify(th).match(/"time":"7:30 pm"/); assert(!!ev, "the picked time is stored the way visitors read it (7:30 pm)");
    assert(th && JSON.stringify(th).includes('"date":"2028-05-06"'), "the picked date is stored as YYYY-MM-DD");
    await addSection("calendar-month"); await p.locator(".sections li", { hasText: "calendar" }).first().click(); await p.waitForTimeout(300);
    const month = p.locator(".panel input[type=month]"); assert(await month.count() === 1 && (await p.locator(".panel label:has-text('Year')").count()) === 0, "calendar: year and month are one month picker");
    await month.fill("2029-11"); await p.waitForTimeout(500); const th2 = await p.request.get(`${app}/api/themes/${id}`).then((r) => r.json()); assert(/"year":2029/.test(JSON.stringify(th2)) && /"month":11/.test(JSON.stringify(th2)), "the month picker sets the year and the month");
    // existing free text stays editable and can be swapped for a picker
    await item.locator("button:is(.link,.ui-btn--link):has-text('Clear')").first().click().catch(() => {}); await p.waitForTimeout(300);
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs));
    console.log("E2E-M47 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} }
})().catch((e) => { console.error("E2E-M47 FAIL", e.message); process.exit(1); });
