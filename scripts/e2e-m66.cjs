// Workspace settings are pages, not dialogs (issue #212): AI & agents, Notifications, Integrations and Admin open at #/workspace/<id>, survive a reload and back/forward, show no dialog, and never scroll inside a container. Fresh server on 4747.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const PAGES = [["AI & agents", "ai"], ["Notifications", "notifications"], ["Integrations", "integrations"], ["Admin", "admin"]];
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [w, h] of [[1280, 720], [390, 800]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(); p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(base);
    if (w === 1280) { await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it"); }
    else { await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("button:has-text('Sign in')"); }
    await p.waitForSelector(".rail");
    for (const [label, id] of PAGES) {
      await p.click(`.rail button:has-text('${label}')`); await p.waitForSelector(".wspage");
      assert(p.url().endsWith(`#/workspace/${id}`), `${label} has its own address at ${w}px`);
      assert((await p.locator(".modal, [role=dialog]").count()) === 0, `${label} is not a dialog at ${w}px`);
      await p.locator(`.rail button[aria-current=page]:has-text('${label}')`).waitFor({ timeout: 5000 }).catch(() => {}); assert((await p.locator(`.rail button[aria-current=page]:has-text('${label}')`).count()) === 1, `${label} is marked current in the sidebar`);
      const inner = await p.evaluate(() => { let e = document.querySelector(".wspage"); const bad = []; for (; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowY; if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight + 1) bad.push(e.className); } return bad; });
      assert(inner.length === 0, `${label} does not scroll inside a container at ${w}px (${inner.join(",")})`);
      await p.reload(); await p.waitForSelector(".wspage"); assert(p.url().endsWith(`#/workspace/${id}`), `${label} survives a reload`);
    }
    await p.goBack(); await p.waitForSelector(".wspage"); assert(p.url().endsWith("#/workspace/integrations"), "back goes to the previous page");
    await p.click(".rail button:has-text('Themes')"); await p.waitForSelector("#dash-templates"); assert(!p.url().includes("workspace") && (await p.locator(".wspage").count()) === 0, "Themes returns to the dashboard");
    await p.goto(base + "#/workspace/nonsense"); await p.waitForSelector("#dash-templates"); assert(true, "an unknown workspace address shows the dashboard");
  }
  assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); await b.close(); console.log("E2E-M66 PASS");
})().catch((e) => { console.log("E2E-M66 FAIL", e.message); process.exit(1); });
