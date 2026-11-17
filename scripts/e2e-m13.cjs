// Dropdown menus: the flat Ghost menu is nested by the theme script; hover/keyboard/click/phone all work.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs");
const dir = "/tmp/claude-0/gb-m13"; execFileSync("npx", ["tsx", "scripts/fixtures-m13.ts", dir], { stdio: "inherit" });
const html = fs.readFileSync(`${dir}/menu.html`, "utf8");
(async () => {
  const fails = []; const ok = (c, m) => { if (!c) fails.push(m); }; const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1100, height: 700 } }); const pg = await ctx.newPage();
  const main = fs.readFileSync(`${dir}/main.js`, "utf8");
  await pg.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: html }); if (u.pathname.endsWith("main.js")) return r.fulfill({ contentType: "text/javascript", body: main }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: fs.readFileSync(`${dir}/screen.css`, "utf8") }); return r.fulfill({ status: 204 }); });
  await pg.goto("http://x.test/"); await pg.waitForSelector(".gb-has-sub");
  const li = await pg.evaluate(() => ({ top: [...document.querySelectorAll("#gb-nav > ul > li")].map((l) => l.firstElementChild.textContent), sub: [...document.querySelectorAll(".gb-sub a")].map((a) => a.textContent), hasSub: document.querySelectorAll(".gb-has-sub").length }));
  ok(JSON.stringify(li.top) === JSON.stringify(["Home", "Products", "About"]), "top-level: " + li.top); ok(JSON.stringify(li.sub) === JSON.stringify(["Plans", "Docs"]), "sub: " + li.sub); ok(li.hasSub === 1, "one parent");
  const vis = () => pg.locator(".gb-sub").isVisible();
  ok(!(await vis()), "submenu should start closed");
  await pg.hover(".gb-has-sub > a"); ok(await vis(), "hover opens submenu"); await pg.mouse.move(5, 400); ok(!(await vis()), "leaving closes it");
  await pg.click(".gb-sub-btn"); ok(await vis(), "button click opens"); ok((await pg.getAttribute(".gb-sub-btn", "aria-expanded")) === "true", "aria-expanded true");
  await pg.keyboard.press("Escape"); ok(!(await vis()), "Escape closes"); ok((await pg.getAttribute(".gb-sub-btn", "aria-expanded")) === "false", "aria-expanded false");
  await pg.click(".gb-sub-btn"); await pg.mouse.click(5, 500); ok(!(await vis()), "click outside closes");
  await pg.setViewportSize({ width: 390, height: 800 }); await pg.click("[data-gb-menu]"); await pg.click(".gb-sub-btn"); ok(await vis(), "phone: submenu opens inline");
  const box = await pg.locator(".gb-sub").boundingBox(); ok(box && box.x >= 0 && box.x + box.width <= 390, "phone submenu inside viewport");
  ok(await pg.evaluate(() => getComputedStyle(document.querySelector(".gb-sub")).position === "static"), "phone submenu is in flow");
  await b.close(); console.log(fails.length ? "E2E-M13 FAIL " + fails.join("; ") : "E2E-M13 PASS"); process.exit(fails.length ? 1 : 0);
})();
