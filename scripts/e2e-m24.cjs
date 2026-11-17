// Tabs (keyboard, ARIA, progressive enhancement) and expandable features, on the minified build.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs");
const dir = "/tmp/claude-0/gb-m24"; execFileSync("npx", ["tsx", "scripts/fixtures-m24.ts", dir], { stdio: "inherit" });
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch();
  const open = async (js) => { const p = await (await b.newContext({ viewport: { width: 1100, height: 800 }, javaScriptEnabled: js })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/home.html`, "utf8") }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: fs.readFileSync(`${dir}/screen.css`, "utf8") }); if (u.pathname.endsWith("main.js")) return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(`${dir}/main.js`, "utf8") }); return r.fulfill({ status: 204 }); });
    await p.goto("http://x.test/"); await p.waitForTimeout(200); p.errs = errs; return p; };
  let p = await open(false);
  assert((await p.locator(".gb-tabpanel:visible").count()) === 3 && !(await p.locator("[role=tablist]").isVisible()), "without JavaScript all three panels show and the empty tab bar stays hidden");
  assert((await p.locator(".gb-acc-i[open]").count()) === 1, "native details work without JavaScript"); await p.close();
  p = await open(true);
  assert(await p.locator("[role=tablist]").isVisible() && (await p.locator(".gb-tabpanel:visible").count()) === 1, "with JavaScript the tabs appear and only the first panel shows");
  const sel = () => p.evaluate(() => [...document.querySelectorAll("[role=tab]")].map((t) => t.getAttribute("aria-selected") + ":" + t.tabIndex).join(" "));
  assert((await sel()) === "true:0 false:-1 false:-1", "ARIA: one selected tab is tabbable, the others are not");
  await p.click("[role=tab] >> nth=1"); assert((await p.locator(".gb-tabpanel:visible h3").innerText()) === "Listen on the go" && (await sel()) === "false:-1 true:0 false:-1", "clicking a tab shows its panel");
  await p.keyboard.press("ArrowRight"); assert((await sel()) === "false:-1 false:-1 true:0" && (await p.evaluate(() => document.activeElement.textContent)) === "Join", "ArrowRight moves selection and focus");
  await p.keyboard.press("ArrowRight"); assert((await sel()) === "true:0 false:-1 false:-1", "arrows wrap around"); await p.keyboard.press("End"); assert((await sel()) === "false:-1 false:-1 true:0", "End selects the last tab"); await p.keyboard.press("Home"); assert((await sel()) === "true:0 false:-1 false:-1", "Home selects the first");
  assert((await p.locator(".gb-tab").first().evaluate((e) => e.getBoundingClientRect().height)) >= 44, "tabs are at least 44px tall to tap");
  const items = p.locator(".gb-acc-i"); assert((await items.nth(0).getAttribute("open")) !== null, "the first expandable item starts open"); await items.nth(1).locator("summary").click(); await p.waitForTimeout(100);
  assert((await items.nth(1).getAttribute("open")) !== null && (await items.nth(0).getAttribute("open")) === null, "single mode: opening one closes the other");
  assert((await p.locator(".gb-bg-glow").count()) === 1 && (await p.locator(".gb-bg-dots").count()) === 1 && (await p.locator(".gb-bg-glow").evaluate((e) => getComputedStyle(e).backgroundImage)).includes("radial-gradient"), "glow and dots backgrounds render");
  assert(p.errs.length === 0, "no page errors on the minified build: " + p.errs); await b.close(); console.log("E2E-M24 PASS");
})().catch((e) => { console.error("E2E-M24 FAIL", e.message); process.exit(1); });
