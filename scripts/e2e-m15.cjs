// Events, community and info sections: no overflow, and the small scripts (past events, countdown, directory filter, today's hours) work.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs");
const dir = "/tmp/claude-0/gb-m15"; execFileSync("npx", ["tsx", "scripts/fixtures-m15.ts", dir], { stdio: "inherit" });
const serve = (pg, page, css) => pg.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/${page}`, "utf8") }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: fs.readFileSync(`${dir}/${css}`, "utf8") }); if (u.pathname.endsWith("main.js")) return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(`${dir}/main.js`, "utf8") }); return r.fulfill({ status: 204 }); });
(async () => {
  const fails = []; const ok = (c, m) => { if (!c) fails.push(m); }; const b = await chromium.launch();
  for (const [name, w] of [["desktop", 1200], ["phone", 390]]) {
    const pg = await (await b.newContext({ viewport: { width: w, height: 800 } })).newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    await serve(pg, "all.html", "screen.css"); await pg.goto("http://x.test/"); await pg.waitForTimeout(1300);
    const m = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, n: document.querySelectorAll(".gb-section").length, tiny: [...document.querySelectorAll(".gb-section")].filter((s) => s.getBoundingClientRect().height < 20 && !s.classList.contains("gb-s-spacer")).map((s) => s.className.match(/gb-s-([a-z-]+)/)[1]) }));
    ok(!errs.length, `${name}: page errors ${errs}`); ok(m.sw <= m.cw, `${name}: horizontal overflow ${m.sw}>${m.cw}`); ok(m.n === 30, `${name}: ${m.n} sections`); ok(!m.tiny.length, `${name}: collapsed ${m.tiny}`);
    if (name === "desktop") {
      const ev = await pg.evaluate(() => [...document.querySelectorAll(".gb-evi")].map((l) => ({ t: l.querySelector("h3").textContent.trim(), hidden: l.hidden })));
      ok(ev.find((e) => e.t.startsWith("Long gone")).hidden === true, "past event should be hidden"); ok(ev.find((e) => e.t.startsWith("Soon")).hidden === false, "future event should show");
      const cd = await pg.evaluate(() => ({ d: document.querySelector('[data-gb-cd="Days"]').textContent, s: document.querySelector('[data-gb-cd="Seconds"]').textContent }));
      ok(/^[23]$/.test(cd.d), "countdown days: " + cd.d); const s1 = cd.s; await pg.waitForTimeout(1100); ok(await pg.evaluate(() => document.querySelector('[data-gb-cd="Seconds"]').textContent) !== s1, "countdown should tick");
      const today = await pg.evaluate(() => [document.querySelectorAll(".gb-oh .gb-today").length, document.querySelector(".gb-oh .gb-today")?.getAttribute("data-gb-dow"), String(new Date().getDay())]); ok(today[0] === 1 && today[1] === today[2], "today's opening hours not highlighted: " + today);
      await pg.fill(".gb-dir-q", "book"); const vis = await pg.evaluate(() => [...document.querySelectorAll(".gb-dir-i")].filter((l) => !l.hidden).map((l) => l.querySelector("h3").textContent)); ok(vis.length === 1 && /Page Turner/.test(vis[0]), "directory filter: " + vis);
      await pg.fill(".gb-dir-q", "zzz"); ok(await pg.evaluate(() => !document.querySelector(".gb-dir-none").hidden), "no-match message should show");
      ok(await pg.locator("table.gb-cal td.gb-cal-has").count() === 2, "calendar should mark 2 days"); ok((await pg.locator(".gb-cal tbody tr").count()) >= 4, "calendar rows");
      ok(await pg.locator("iframe[src^='https://www.openstreetmap.org/export/embed.html']").count() === 1, "map iframe");
      ok(await pg.locator("form[data-gb-form] select").count() === 1, "RSVP form select");
    }
    await pg.screenshot({ path: `/tmp/claude-0/m15-${name}.png`, fullPage: true });
  }
  const pg = await (await b.newContext({ viewport: { width: 800, height: 700 } })).newPage(); await serve(pg, "err.html", "screen-err.css"); await pg.goto("http://x.test/");
  ok(await pg.locator(".gb-eh").count() === 1 && (await pg.locator(".gb-eh-tags li").count()) >= 1, "error-help renders with topics");
  await b.close(); console.log(fails.length ? "E2E-M15 FAIL " + fails.join("; ") : "E2E-M15 PASS"); process.exit(fails.length ? 1 : 0);
})();
