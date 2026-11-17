// Commerce / portfolio / docs / media sections: layout without overflow, embeds allow-listed, code blocks enhanced, audio native.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs");
const dir = "/tmp/claude-0/gb-m17"; const n = execFileSync("npx", ["tsx", "scripts/fixtures-m17.ts", dir]).toString().trim(); const N = Number(n.split(" ")[0]);
(async () => {
  const fails = []; const ok = (c, m) => { if (!c) fails.push(m); }; const b = await chromium.launch();
  for (const [name, w] of [["desktop", 1200], ["phone", 390]]) {
    const pg = await (await b.newContext({ viewport: { width: w, height: 800 } })).newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    await pg.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/all.html`, "utf8") }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: fs.readFileSync(`${dir}/screen.css`, "utf8") }); if (u.pathname.endsWith("main.js")) return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(`${dir}/main.js`, "utf8") }); return r.fulfill({ status: 204 }); });
    await pg.goto("http://x.test/"); await pg.waitForTimeout(500);
    const m = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, n: document.querySelectorAll(".gb-section").length, tiny: [...document.querySelectorAll(".gb-section")].filter((s) => s.getBoundingClientRect().height < 20).map((s) => s.className.match(/gb-s-([a-z-]+)/)[1]) }));
    ok(!errs.length, `${name}: page errors ${errs}`); ok(m.sw <= m.cw, `${name}: horizontal overflow ${m.sw}>${m.cw}`); ok(m.n === N, `${name}: ${m.n}/${N} sections`); ok(!m.tiny.length, `${name}: collapsed ${m.tiny}`);
    if (name === "desktop") {
      ok(await pg.locator("iframe[src^='https://www.youtube-nocookie.com/embed/']").count() === 1, "hero video embeds via the privacy-friendly host");
      ok(await pg.locator("iframe[src^='https://calendly.com/example/intro']").count() === 1, "booking embeds the allow-listed Calendly page");
      ok(await pg.locator(".gb-cn .gb-code-bar, .gb-cn .gb-copy").count() >= 1, "code snippet gets the theme's code bar / copy button");
      ok(await pg.locator("audio[controls][preload=none]").count() === 2, "native audio players, not preloaded");
      ok(await pg.locator(".gb-rstars").count() >= 3, "star ratings render");
      ok((await pg.locator(".gb-sk-fill").first().evaluate((e) => e.getBoundingClientRect().width)) > 20, "skill bars have width");
      ok((await pg.locator(".gb-st-pill").count()) === 2 && (await pg.locator(".gb-st-all").innerText()).includes("Degraded"), "status board shows the worst state");
      const ids = await pg.evaluate(() => [...document.querySelectorAll("[id]")].map((e) => e.id)); ok(new Set(ids).size === ids.length, "no duplicate ids");
    }
    await pg.screenshot({ path: `/tmp/claude-0/m17-${name}.png`, fullPage: true });
  }
  await b.close(); console.log(fails.length ? "E2E-M17 FAIL " + fails.join("; ") : "E2E-M17 PASS"); process.exit(fails.length ? 1 : 0);
})();
