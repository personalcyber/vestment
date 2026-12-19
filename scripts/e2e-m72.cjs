// Donations section in a real browser (issue #274 follow-ups). Self-contained: spawns its own server.
// Bold: the goal bar fills and the number counts up, and with reduced motion both show their final state at once.
// Monthly choice: a keyboard-operable One-off / Monthly toggle swaps the links; without JavaScript both sets stay visible.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m72-")); const port = 4872; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const errs = [];
  try {
    const H = { "x-gb-csrf": "1", "content-type": "application/json" };
    const boot = await b.newContext(); const post = async (u, data) => { const r = await boot.request.post(app + u, { headers: H, data }); if (!r.ok()) throw new Error(u + " " + r.status() + " " + await r.text()); return r.json(); };
    await post("/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await post("/api/themes", { name: "Donate", template: "blank" });
    const add = (settings) => post(`/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "donation", settings }] });
    for (let i = 0; i < 2; i++) await post(`/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "spacer", settings: { height: 400 }, index: 0 }] }); // push the goal below the fold
    await add({ style: "bold", suggested: 2, goalTarget: 1000, goalRaised: 640, goalSupporters: 12 });
    await add({ style: "card", frequency: true, amounts: [{ label: "$5", url: "https://pay.test/5", monthlyUrl: "https://pay.test/5m" }, { label: "$10", url: "https://pay.test/10", monthlyUrl: "https://pay.test/10m" }], otherUrl: "https://pay.test/o", otherMonthlyUrl: "https://pay.test/om" });
    const url = `${app}/api/themes/${t.id}/preview/home`;
    const open = async (opts) => { const c = await b.newContext({ viewport: { width: 1000, height: 900 }, ...opts }); await c.addCookies(await boot.cookies()); const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return p; };
    const state = (p) => p.evaluate(() => { const f = document.querySelector(".gb-s-donation .gb-don-fill"), n = document.querySelector(".gb-s-donation [data-gb-countup]"); return { width: f.getBoundingClientRect().width / f.parentElement.getBoundingClientRect().width, text: n.textContent, wait: !!document.querySelector(".gb-don-wait"), transition: getComputedStyle(f).transitionDuration }; });

    // motion allowed: waits empty below the fold, then fills and counts up when scrolled to
    let p = await open({ reducedMotion: "no-preference", viewport: { width: 1000, height: 500 } }); await p.goto(url); await p.waitForSelector(".gb-don-fill", { state: "attached" });
    const before = await state(p);
    assert(before.wait && before.width === 0, "out of view the bar waits empty: " + JSON.stringify(before));
    await p.locator(".gb-don-bold").scrollIntoViewIfNeeded(); await p.waitForTimeout(350); const mid = await state(p); await p.waitForTimeout(2500); const end = await state(p);
    assert(mid.width > 0 && mid.width < 0.64 && Number(mid.text.replace(/,/g, "")) < 640, "shortly after it shows, bar and number are partway: " + JSON.stringify(mid));
    assert(end.text === "640" && Math.abs(end.width - 0.64) < 0.02 && !end.wait, "it ends on 640 and a 64% bar: " + JSON.stringify(end));
    await p.context().close();

    // reduced motion: final state straight away, nothing animates
    p = await open({ reducedMotion: "reduce", viewport: { width: 1000, height: 500 } }); await p.goto(url); await p.waitForSelector(".gb-don-fill", { state: "attached" });
    const r = await state(p);
    assert(r.text === "640" && Math.abs(r.width - 0.64) < 0.02 && !r.wait && r.transition === "0s", "reduced motion shows the final goal at once, with no transition: " + JSON.stringify(r));
    await p.locator(".gb-don-bold").scrollIntoViewIfNeeded();
    assert((await p.evaluate(() => getComputedStyle(document.querySelector(".gb-don-bold .gb-btn")).transitionDuration)) === "0s", "reduced motion also drops the hover lift");
    await p.context().close();

    // motion off in the section: no wait class, final state, no count-up hook
    // (covered by the core test: no data-gb-don attribute)

    // monthly toggle
    p = await open({}); await p.goto(url); await p.waitForSelector(".gb-don-tog", { state: "attached" });
    const hrefs = () => p.evaluate(() => [...document.querySelectorAll(".gb-don-card .gb-don-grp:not([hidden]) a.gb-btn")].map((a) => a.getAttribute("href")));
    assert((await p.locator(".gb-don-tog").getAttribute("role")) === "group" && !!(await p.locator(".gb-don-tog").getAttribute("aria-label")), "the toggle is a labelled group");
    assert(JSON.stringify(await hrefs()) === JSON.stringify(["https://pay.test/5", "https://pay.test/10", "https://pay.test/o"]), "one-off links show first");
    await p.locator(".gb-don-tog button").nth(1).focus(); await p.keyboard.press("Enter");
    assert(JSON.stringify(await hrefs()) === JSON.stringify(["https://pay.test/5m", "https://pay.test/10m", "https://pay.test/om"]), "Enter on Monthly swaps to the monthly links");
    assert((await p.locator(".gb-don-tog button").nth(1).getAttribute("aria-pressed")) === "true" && (await p.locator(".gb-don-tog button").nth(0).getAttribute("aria-pressed")) === "false", "pressed state is exposed");
    const box = await p.locator(".gb-don-tog button").first().boundingBox(); assert(box.height >= 44, "toggle buttons are at least 44px tall");
    await p.locator(".gb-don-tog button").nth(0).focus(); await p.keyboard.press("Space");
    assert((await hrefs())[0] === "https://pay.test/5", "Space on One-off goes back");
    await p.context().close();

    // no JavaScript: both sets visible, each under its label
    const nj = await b.newContext({ javaScriptEnabled: false, viewport: { width: 1000, height: 900 } }); await nj.addCookies(await boot.cookies()); p = await nj.newPage(); await p.goto(url);
    assert((await p.locator(".gb-don-card .gb-don-grp:visible").count()) === 2 && (await p.locator(".gb-don-card .gb-don-gl:visible").count()) === 2 && (await p.locator(".gb-don-tog").count()) === 0, "without JavaScript both groups and their labels are visible, and there is no toggle");
    assert((await p.locator(".gb-don-bold .gb-don-fill").evaluate((f) => f.getBoundingClientRect().width / f.parentElement.getBoundingClientRect().width)) > 0.6, "without JavaScript the goal bar shows its final value");
    await nj.close();
    assert(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join("; ") : ""));
    console.log("DONATIONS BROWSER CHECK PASSED");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
