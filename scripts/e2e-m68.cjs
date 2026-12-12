// Account and site tools are pages, not dialogs (issue #212): #/account/profile, #/account/security and #/site/<id>/<tool> show no dialog, survive a reload, and do not scroll inside a container.
// Fresh server expected on :4747. The connected-site tools are driven by e2e-m5 (audit), e2e-m19 (speed), e2e-m48/m59 (bulk edit) and e2e-m64 (new post).
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const noInnerScroll = (p) => p.evaluate(() => { let e = document.querySelector(".wspage"); const bad = []; for (; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowY; if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight + 1) bad.push(e.className); } return bad; });
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [w, h] of [[1280, 720], [390, 800]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(); p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(base);
    await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery");
    if (w === 1280) { await p.click("text=Create account"); await p.click("text=I've saved it"); } else await p.click("button:has-text('Sign in')");
    for (const [item, id, heading] of [["Account", "profile", "Change password"], ["Security", "security", "Two-step verification"]]) {
      await p.click("[aria-label^='Account menu']"); await p.click(`[role=menuitem]:has-text('${item}')`); await p.waitForSelector(`h3:has-text('${heading}')`);
      assert(p.url().endsWith(`#/account/${id}`), `${item} has its own address at ${w}px`);
      assert((await p.locator(".modal, [role=dialog]").count()) === 0, `${item} is not a dialog at ${w}px`);
      assert((await noInnerScroll(p)).length === 0, `${item} does not scroll inside a container at ${w}px`);
      await p.reload(); await p.waitForSelector(`h3:has-text('${heading}')`); assert(p.url().endsWith(`#/account/${id}`), `${item} survives a reload`);
    }
    await p.click("[role=tab]:has-text('Account')"); await p.waitForSelector("h3:has-text('Change password')"); assert(p.url().endsWith("#/account/profile"), "the tabs switch between the two account pages");
    await p.click(".rail button:has-text('Themes')"); await p.waitForSelector("#dash-templates"); assert(!p.url().includes("account"), "Themes returns to the dashboard from the account pages");
    for (const tool of ["audit", "speed", "content", "new-post"]) {
      await p.goto(base + `#/site/nonexistent/${tool}`); await p.waitForSelector("text=not available to your account"); assert((await p.locator(".modal, [role=dialog]").count()) === 0, `${tool} for an unknown site shows a notice at ${w}px`);
    }
    await p.goto(base + "#/site/x/nonsense"); await p.waitForSelector("#dash-templates"); assert(true, "an unknown site tool shows the dashboard");
  }
  assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); await b.close(); console.log("E2E-M68 PASS");
})().catch((e) => { console.log("E2E-M68 FAIL", e.message); process.exit(1); });
