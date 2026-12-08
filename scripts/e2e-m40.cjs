// Sign-in security in the browser: authenticator app, recovery codes, passkeys (Chromium virtual authenticator), sessions, and the "passkeys unavailable" notice.
// Fresh server expected, reached as http://localhost:4747 (passkeys need a real host name, not an IP). Run in Chromium only.
const { chromium } = require("playwright"); const crypto = require("node:crypto");
const base = process.argv[2] || "http://localhost:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const b32 = (s) => { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, v = 0; const out = []; for (const ch of s.replace(/[\s=]/g, "").toUpperCase()) { v = (v << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };
const totp = (secret, step) => { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac("sha1", b32(secret)).update(m).digest(); const o = h[19] & 15; return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0"); };
const stepNow = () => Math.floor(Date.now() / 30000);
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  const cdp = await ctx.newCDPSession(p); await cdp.send("WebAuthn.enable"); await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const signIn = async () => { await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("button:is(.primary,.ui-btn--primary)"); };
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it"); await p.waitForSelector("text=Themes");
  // ---- authenticator app ----
  await p.click("[aria-label^='Account menu']"); await p.click("[role=menuitem]:has-text('Security')"); await p.click("button:has-text('Set up an authenticator app')"); await p.waitForSelector(".qr svg");
  const secret = (await p.locator("code.token").first().innerText()).trim(); assert(/^[A-Z2-7]{32}$/.test(secret), "the setup screen shows a key to type in by hand");
  await p.fill('input[autocomplete="one-time-code"]', "000000"); await p.click("button:has-text('Turn on')"); await p.waitForSelector("text=That code is not right"); assert(true, "a wrong code is refused");
  const enrolStep = stepNow(); await p.fill('input[autocomplete="one-time-code"]', totp(secret, enrolStep)); await p.click("button:has-text('Turn on')"); await p.waitForSelector("text=Save your recovery codes");
  const codes = (await p.locator("pre.token").innerText()).trim().split(/\s+/); assert(codes.length === 10 && codes.every((c) => /^[a-z2-9]{5}-[a-z2-9]{5}$/.test(c)), "ten recovery codes are shown once");
  await p.click("button:has-text('I have saved them')"); assert((await p.locator("text=10 recovery codes left").count()) === 1, "the page counts the recovery codes left");
  // ---- passkey ----
  assert((await p.locator("[data-testid=passkey-note]").count()) === 0, "passkeys are offered on localhost");
  await p.fill('input[aria-label="Passkey name"]', "Test key"); await p.click("button:has-text('Add a passkey')"); await p.waitForSelector("li:has-text('Test key')"); assert(true, "a passkey can be added");
  assert((await p.locator("text=this device").count()) >= 1, "the session list marks this device");
  await p.click("button:has-text('Close')"); await p.click("[aria-label^='Account menu']"); await p.click("[role=menuitem]:has-text('Sign out')"); await p.waitForSelector("text=Sign in");
  // ---- sign in with a recovery code (no waiting for the next 30 s step) ----
  await signIn(); await p.waitForSelector("text=Two-step verification"); assert(true, "the password alone does not sign in when two-step is on");
  await p.fill('input[autocomplete="one-time-code"]', "000000"); await p.click("button:has-text('Verify')"); await p.waitForSelector("text=That code is not right"); assert(true, "a wrong code is refused at sign-in");
  await p.click("button:has-text('Use a recovery code')"); await p.fill('input[autocomplete="one-time-code"]', codes[0]); await p.click("button:has-text('Verify')"); await p.waitForSelector("text=Themes"); assert(true, "a recovery code signs in");
  await p.click("[aria-label^='Account menu']"); await p.click("[role=menuitem]:has-text('Sign out')"); await p.waitForSelector("text=Sign in"); await signIn(); await p.waitForSelector("text=Two-step verification");
  await p.click("button:has-text('Use a recovery code')"); await p.fill('input[autocomplete="one-time-code"]', codes[0]); await p.click("button:has-text('Verify')"); await p.waitForSelector("text=That code is not right"); assert(true, "a recovery code works only once");
  // ---- sign in with the app code, once the next step has begun ----
  while (stepNow() === enrolStep) await p.waitForTimeout(1000);
  await p.click("button:has-text('Use my authenticator app')"); await p.fill('input[autocomplete="one-time-code"]', totp(secret, stepNow())); await p.click("button:has-text('Verify')"); await p.waitForSelector("text=Themes"); assert(true, "the authenticator code signs in");
  await p.click("[aria-label^='Account menu']"); await p.click("[role=menuitem]:has-text('Sign out')"); await p.waitForSelector("text=Sign in");
  // ---- sign in with the passkey, no username ----
  await p.click("button:has-text('Sign in with a passkey')"); await p.waitForSelector("text=Themes"); assert(true, "a passkey signs in without a username or code");
  await p.click("[aria-label^='Account menu']"); await p.click("[role=menuitem]:has-text('Security')"); await p.waitForSelector("li:has-text('passkey')"); assert((await p.locator("li:has-text('passkey')").count()) >= 1, "the session list shows how each session signed in");
  // ---- the unavailable notice ----
  await p.click("button:has-text('Close')"); await p.click("[aria-label^='Account menu']"); await p.click("[role=menuitem]:has-text('Sign out')"); await p.waitForSelector("text=Sign in");
  await p.route("**/api/auth/passkeys/status", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ available: false, reason: "Passkeys need a secure address (https, or localhost)." }) }));
  await p.reload(); await p.waitForSelector("[data-testid=passkey-note]"); assert((await p.locator("button:has-text('Sign in with a passkey')").count()) === 0, "without passkey support the button is replaced by the reason");
  assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); await b.close(); console.log("E2E-M40 PASS");
})().catch((e) => { console.error("E2E-M40 FAIL", e.message); process.exit(1); });
