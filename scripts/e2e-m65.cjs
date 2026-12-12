// The editor's top bar is an Office-style ribbon: labelled groups on one row that never wraps; narrow screens collapse whole groups into "Name ▾" popovers. Spawns its own server.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m65-")); const port = 4865; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const errs = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1900, height: 800 } })).newPage(); p.on("pageerror", (e) => errs.push(e.message));
    const H = { "x-gb-csrf": "1", "content-type": "application/json" };
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it"); await p.waitForSelector("button:has-text('New template')", { timeout: 15000 });
    const t = await (await p.request.post(`${app}/api/themes`, { headers: H, data: { name: "Ribbon", template: "blank" } })).json(); await p.goto(`${app}/#/theme/${t.id}`); await p.reload(); await p.waitForSelector(".ribbon", { timeout: 15000 });
    const read = () => p.evaluate(() => { const r = document.querySelector(".ribbon"); const g = [...document.querySelectorAll(".ribbon-group")]; return { fits: r.scrollWidth <= r.clientWidth + 1, tops: [...new Set(g.map((e) => Math.round(e.getBoundingClientRect().top)))], collapsed: g.filter((e) => e.classList.contains("is-collapsed")).map((e) => e.dataset.group), labels: [...document.querySelectorAll(".ribbon .tool .lbl")].filter((e) => e.offsetParent && e.getBoundingClientRect().width > 4).length, tools: document.querySelectorAll(".ribbon .tool").length }; });
    await p.waitForTimeout(300); let r = await read();
    assert(r.collapsed.length === 0 && r.fits && r.tops.length === 1, "at 1900px every group is open on one row");
    assert(r.labels >= 10, `the buttons show their text labels (${r.labels} of ${r.tools})`);
    assert(await p.locator(".bar button.themebtn").count() === 1 && await p.locator(".ribbon select").count() >= 3, "the colour picker and the preview selects are in the ribbon");
    let prev = 0;
    for (const w of [1400, 1000, 700]) {
      await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(300); r = await read();
      assert(r.fits && r.tops.length === 1, `at ${w}px the ribbon stays on one row (collapsed: ${r.collapsed.join(", ") || "none"})`);
      assert(r.collapsed.length >= prev, `narrower means the same or more groups collapse (${r.collapsed.length})`); prev = r.collapsed.length;
      if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/ribbon-${w}.png`, clip: { x: 0, y: 0, width: w, height: 190 } });
    }
    assert(prev >= 2, "at 700px several groups have collapsed");
    const g = p.locator(".ribbon-group.is-collapsed").first(); const btn = g.locator("> button"); const body = g.locator(".ribbon-body");
    assert(!(await body.isVisible()), "a collapsed group's controls are hidden until it is opened");
    await btn.click(); assert(await body.isVisible() && (await btn.getAttribute("aria-expanded")) === "true", "clicking the group button opens its popover");
    await p.keyboard.press("Escape"); await p.waitForTimeout(100);
    assert(!(await body.isVisible()) && await btn.evaluate((e) => e === document.activeElement), "Escape closes it and focus returns to the group button");
    await btn.click(); await p.mouse.click(10, 400); await p.waitForTimeout(100); assert(!(await body.isVisible()), "clicking elsewhere closes it");
    await p.setViewportSize({ width: 1900, height: 800 }); await p.waitForTimeout(300); r = await read(); assert(r.collapsed.length === 0, "widening the window brings the groups back");
    assert(errs.length === 0, "no page errors: " + errs.join("; "));
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
