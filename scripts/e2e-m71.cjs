// Optional CAPTCHA on forms (issue #233), in a real browser against the preview of a generated theme. Self-contained: spawns its own server.
// Self-hosted: the page's script solves the proof of work, the entry is stored, a second entry gets a fresh challenge, a failing challenge endpoint shows "try again".
// Third-party: the provider's script is loaded from the form's own data-src (stubbed here, no network), and its answer is posted with the entry.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m71-")); const port = 4871; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const errs = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 900, height: 900 } }); const H = { "x-gb-csrf": "1", "content-type": "application/json" };
    const post = async (u, data) => { const r = await ctx.request.post(app + u, { headers: H, data }); if (!r.ok()) throw new Error(u + " " + r.status() + " " + await r.text()); return r.json(); };
    await post("/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await post("/api/themes", { name: "Forms", template: "blank" });
    const section = async (settings) => (await post(`/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "contact", settings }] })).theme.pages.home.at(-1);
    const integ = (data) => ctx.request.put(app + "/api/integrations", { headers: H, data });
    const entries = async (formId) => (await (await ctx.request.get(`${app}/api/forms/${formId}/submissions`)).json());
    const open = async () => { const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); await p.goto(`${app}/api/themes/${t.id}/preview/home`); await p.waitForSelector("form[data-gb-form]"); return p; };
    const fill = async (p, f = "form[data-gb-form]") => { await p.fill(`${f} input[name=name]`, "Ada Lovelace"); await p.fill(`${f} input[name=email]`, "ada@example.com"); await p.fill(`${f} textarea[name=message]`, "Hello, I would like a quote."); };

    // self-hosted
    await integ({ captchaDefault: "selfhosted" }); const sec = await section({}); const id = sec.settings.formId;
    let p = await open();
    assert((await p.locator("[data-gb-captcha=selfhosted]").count()) === 1, "the form shows the self-hosted check");
    await p.waitForFunction(() => document.querySelector("[name=_cap]").value.length > 20, null, { timeout: 20000 });
    assert(/Verified/.test(await p.locator(".gb-captcha-text").textContent()), "the page solves the puzzle by itself and says so");
    await fill(p); await p.waitForTimeout(2300); await p.click("button[type=submit]"); await p.waitForSelector(".gb-form-msg:not([hidden])");
    assert(!(await p.locator(".gb-form-msg.err").count()), "the entry is accepted: " + (await p.locator(".gb-form-msg").textContent()));
    let e = await entries(id); assert(e.total === 1 && e.spam === 0, "one real entry, no spam");
    await p.waitForFunction(() => document.querySelector("[name=_cap]").value.length > 20, null, { timeout: 20000 }); // a fresh puzzle after the post
    await p.close();
    p = await open(); await p.route(`**/f/${id}/captcha`, (r) => r.fulfill({ status: 500, body: "{}" })); await p.reload(); await p.waitForSelector("form[data-gb-form]"); await fill(p); await p.waitForTimeout(2300); await p.click("button[type=submit]"); await p.waitForSelector(".gb-form-msg.err");
    assert(/try again/i.test(await p.locator(".gb-form-msg").textContent()), "an unsolved check says to try again");
    e = await entries(id); assert(e.total === 1, "nothing was stored for it"); await p.close();

    // third-party: a form with Turnstile; the provider's script is stubbed
    await integ({ turnstileSite: "0x4AAAAAAA-site-1234", turnstileSecret: "0x4AAAAAAA-secret-1234", captchaDefault: "off" }); const s2 = await section({ captcha: "turnstile" });
    // The editor's own preview forbids third-party scripts (script-src 'self'); serve the same page without that header, as a deployed site would.
    p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); const prev = `${app}/api/themes/${t.id}/preview/home`; const body = await (await ctx.request.get(prev)).text();
    await p.route(prev, (r) => r.fulfill({ contentType: "text/html", body })); const posted = []; let scriptSeen = "";
    await p.route("https://challenges.cloudflare.com/**", (r) => { scriptSeen = r.request().url(); r.fulfill({ contentType: "text/javascript", body: `window.turnstile={render:function(el,o){var i=document.createElement("input");i.type="hidden";i.name="cf-turnstile-response";i.value="stub-answer-for-"+o.sitekey;el.appendChild(i);return 1},reset:function(){}}` }); });
    await p.route(`**/f/${s2.settings.formId}`, (r) => { if (r.request().method() === "POST") { posted.push(JSON.parse(r.request().postData())); r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, message: "Thanks!" }) }); } else r.continue(); });
    await p.goto(prev); await p.waitForSelector("[data-gb-captcha=turnstile]"); await p.waitForSelector("[name=cf-turnstile-response]", { state: "attached", timeout: 10000 });
    assert(scriptSeen.startsWith("https://challenges.cloudflare.com/turnstile/v0/api.js"), "Turnstile's script is loaded from this form only");
    const f2 = `form[action$="/f/${s2.settings.formId}"]`; await fill(p, f2); await p.click(`${f2} button[type=submit]`); await p.waitForSelector(`${f2} .gb-form-msg:not([hidden])`);
    assert(posted.length === 1 && posted[0]["cf-turnstile-response"] === "stub-answer-for-0x4AAAAAAA-site-1234", "the provider's answer is sent with the entry");
    assert(!JSON.stringify(posted).includes("secret"), "no secret reaches the page");
    const html = await (await ctx.request.get(`${app}/api/themes/${t.id}/preview/home`)).text();
    assert(!html.includes("0x4AAAAAAA-secret-1234"), "the secret key is not in the page");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs));
    console.log("E2E-M71 PASS");
  } catch (e) { console.log("E2E-M71 FAIL", e.message); process.exitCode = 1; }
  finally { await b.close(); try { process.kill(-srv.pid); } catch {} }
})();
