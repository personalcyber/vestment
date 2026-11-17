// Cookie consent banner on real theme output: default deny, accept/reject, memory, reopening, gated scripts.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs");
const dir = "/tmp/claude-0/gb-m22"; execFileSync("npx", ["tsx", "scripts/fixtures-m22.ts", dir], { stdio: "inherit" });
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1100, height: 800 } });
  const open = async () => { const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/home.html`, "utf8") }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: fs.readFileSync(`${dir}/screen.css`, "utf8") }); if (u.pathname.endsWith("main.js")) return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(`${dir}/main.js`, "utf8") }); return r.fulfill({ status: 204 }); });
    await p.goto("http://x.test/"); await p.waitForTimeout(250); p.errs = errs; return p; };
  const consentCalls = (p) => p.evaluate(() => (window.dataLayer || []).map((a) => [...a]).filter((a) => a[0] === "consent").map((a) => [a[1], a[2].analytics_storage]));
  let p = await open();
  assert((await consentCalls(p))[0].join() === "default,denied", "everything starts denied (Consent Mode default is the first call)");
  assert(await p.locator("div[data-gb-consent]").isVisible(), "first visit shows the banner"); assert(!(await p.locator("[data-gb-consent-open]").isVisible()), "the reopen button is hidden while deciding");
  const box = await p.locator("div[data-gb-consent]").boundingBox(); assert(box.y + box.height <= 800 && box.x >= 0 && box.x + box.width <= 1100, "the banner sits inside the viewport");
  assert((await p.evaluate(() => [window.__plain || 0, window.__ran || 0])).join() === "1,0", "a normal script runs, the consent-gated one does not");
  await p.click("[data-gb-consent-accept]"); assert((await consentCalls(p)).pop().join() === "update,granted", "Accept grants consent");
  assert((await p.evaluate(() => window.__ran)) === 1, "the gated analytics script now runs (once)"); assert(!(await p.locator("div[data-gb-consent]").isVisible()) && (await p.locator("[data-gb-consent-open]").isVisible()), "banner closes and the 'Cookie settings' button appears");
  await p.close(); p = await open(); assert(!(await p.locator("div[data-gb-consent]").isVisible()), "a returning visitor isn't asked again");
  assert((await consentCalls(p)).map((x) => x.join()).join("|") === "default,denied|update,granted", "the remembered choice is applied right after the default"); assert((await p.evaluate(() => window.__ran)) === 1, "the gated script runs for a returning visitor who accepted");
  await p.click("[data-gb-consent-open]"); assert(await p.locator("div[data-gb-consent]").isVisible(), "'Cookie settings' reopens the banner"); await p.click("[data-gb-consent-reject]"); assert((await consentCalls(p)).pop().join() === "update,denied", "Reject denies consent");
  await p.close(); p = await open(); assert((await consentCalls(p)).pop().join() === "update,denied" && (await p.evaluate(() => window.__ran || 0)) === 0, "a visitor who rejected stays denied and the gated script never runs");
  await p.keyboard.press("Tab"); assert(p.errs.length === 0, "no page errors: " + p.errs); await b.close(); console.log("E2E-M22 PASS");
})().catch((e) => { console.error("E2E-M22 FAIL", e.message); process.exit(1); });
