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
  // a glass (blurred) header that is not sticky, above a hero with a picture background: the dropdown must paint over the hero, not under it
  { const pb0 = await pg.locator(".gb-has-sub > a").boundingBox(); await pg.mouse.move(pb0.x + pb0.width / 2, pb0.y + pb0.height / 2); ok(await vis(), "open for the paint-order check");
    const top = await pg.evaluate(() => { const a = document.querySelector(".gb-sub a"); const r = a.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && e.closest(".gb-sub") !== null; });
    ok(top, "the submenu is the topmost thing at its own position, not covered by the hero"); await pg.mouse.move(5, 400); }
  // the pointer moves slowly from the parent link down to a sub-link: the panel must stay open all the way, and the link under the pointer is highlighted
  { await pg.mouse.move(5, 400); const pb = await pg.locator(".gb-has-sub > a").boundingBox(); await pg.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); ok(await vis(), "re-open by hover");
    const lb = await pg.locator(".gb-sub a").first().boundingBox(); const x = lb.x + 10, y0 = pb.y + pb.height / 2, y1 = lb.y + lb.height / 2; let lost = false;
    for (let i = 1; i <= 40; i++) { await pg.mouse.move(x, y0 + ((y1 - y0) * i) / 40); if (!(await vis())) { lost = true; break; } }
    ok(!lost, "the dropdown stays open while the pointer travels to its first link");
    const bg = async (n) => pg.locator(".gb-sub a").nth(n).evaluate((e) => getComputedStyle(e).backgroundColor);
    const idle = await bg(1), hot = await bg(0); ok(hot !== idle && hot !== "rgba(0, 0, 0, 0)", "the link under the pointer is highlighted: " + hot + " vs " + idle);
    await pg.mouse.move(5, 400); }
  await pg.click(".gb-sub-btn"); ok(await vis(), "button click opens"); ok((await pg.getAttribute(".gb-sub-btn", "aria-expanded")) === "true", "aria-expanded true");
  await pg.keyboard.press("Escape"); ok(!(await vis()), "Escape closes"); ok((await pg.getAttribute(".gb-sub-btn", "aria-expanded")) === "false", "aria-expanded false");
  await pg.click(".gb-sub-btn"); await pg.mouse.click(5, 500); ok(!(await vis()), "click outside closes");
  await pg.setViewportSize({ width: 390, height: 800 }); await pg.click("[data-gb-menu]"); await pg.click(".gb-sub-btn"); ok(await vis(), "phone: submenu opens inline");
  const box = await pg.locator(".gb-sub").boundingBox(); ok(box && box.x >= 0 && box.x + box.width <= 390, "phone submenu inside viewport");
  ok(await pg.evaluate(() => getComputedStyle(document.querySelector(".gb-sub")).position === "static"), "phone submenu is in flow");
  await b.close(); console.log(fails.length ? "E2E-M13 FAIL " + fails.join("; ") : "E2E-M13 PASS"); process.exit(fails.length ? 1 : 0);
})();
