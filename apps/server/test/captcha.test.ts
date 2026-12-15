import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { applyCommand, buildTheme, createTheme } from "@ghost-editor/core";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { validateTheme } from "../src/validate.ts";

const GOOD = { name: "Ada Lovelace", email: "ada@example.com", message: "Hello there" };
const SECRET = "0x4AAAAAAA-secret-key-1234";
const SITE = "0x4AAAAAAA-site-key-5678";

async function boot() {
  const dir = mkdtempSync(join(tmpdir(), "gb-cap-")); const db = openDb(join(dir, "t.db")); const kek = randomBytes(32);
  const app = createApp({ db, kek, dataDir: dir, trustProxy: true }); let cookie = "";
  const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json";
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  const theme = await (await api("POST", "/api/themes", { name: "Forms" })).json();
  // the time and link checks have their own tests: here only the CAPTCHA decides
  const add = async (settings: Record<string, unknown> = {}) => (await (await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "contact", settings: { spamChecks: "off", ...settings } }] })).json()).theme.pages.home.at(-1).settings.formId as string;
  let n = 0; const ip = () => `10.2.${Math.floor(n / 250)}.${n++ % 250}`;
  const send = (formId: string, body: unknown = GOOD) => app.request(`/f/${formId}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", "x-forwarded-for": ip() }, body: JSON.stringify(body) });
  const challenge = async (formId: string) => (await app.request(`/f/${formId}/captcha`, { headers: { "x-forwarded-for": ip() } }));
  const count = (formId: string, status: string) => (db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE form_id=? AND status=?").get(formId, status) as any).n as number;
  const reasons = (formId: string) => (db.prepare("SELECT spam_reason AS r FROM submissions WHERE form_id=? AND status='spam'").all(formId) as any[]).map((r) => r.r);
  return { app, api, db, theme, add, send, challenge, count, reasons };
}
type T = Awaited<ReturnType<typeof boot>>;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** What the visitor's browser does: find the number behind the challenge. */
const solve = (c: any, tamper = false) => { let n = 0; while (sha(c.salt + n) !== c.challenge) n++; return Buffer.from(JSON.stringify({ salt: c.salt, challenge: c.challenge, signature: tamper ? "0".repeat(64) : c.signature, number: n })).toString("base64"); };
const setup = (t: T, patch: Record<string, unknown>) => t.api("PUT", "/api/integrations", patch);
const stubVerify = (answer: () => Response | Promise<Response>) => { const f = vi.fn(async (_u: any, _i?: any) => answer()); vi.stubGlobal("fetch", f); return f; };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("CAPTCHA settings", () => {
  it("keeps secrets encrypted and never returns them, and rejects an unknown default", async () => {
    const t = await boot();
    const res = await (await setup(t, { turnstileSite: SITE, turnstileSecret: SECRET, captchaDefault: "turnstile" })).json();
    expect(res).toMatchObject({ turnstileSite: true, turnstileSecret: true, hcaptchaSecret: false, captchaDefault: "turnstile" });
    expect(JSON.stringify(res)).not.toContain(SECRET);
    expect(JSON.stringify(await (await t.api("GET", "/api/integrations")).json())).not.toContain(SECRET);
    const stored = (t.db.prepare("SELECT value FROM kv WHERE key='integration_turnstileSecret'").get() as any).value as string;
    expect(stored).not.toContain(SECRET);
    expect((await setup(t, { captchaDefault: "recaptcha" })).status).toBe(400);
    await setup(t, { captchaDefault: "off", turnstileSecret: null });
    expect(await (await t.api("GET", "/api/integrations")).json()).toMatchObject({ turnstileSecret: false, captchaDefault: "off" });
  });
});

describe("self-hosted challenge", () => {
  it("lets a solved challenge through once and refuses missing, tampered, replayed, expired and other-form answers", async () => {
    const t = await boot(); await setup(t, { captchaDefault: "selfhosted" });
    const id = await t.add(); const other = await t.add();
    expect((await t.send(id)).status).toBe(400); // no answer
    const c = await (await t.challenge(id)).json(); expect(c).toMatchObject({ algorithm: "SHA-256", maxnumber: 100000 });
    expect((await t.send(id, { ...GOOD, _cap: solve(c, true) })).status).toBe(400); // forged signature
    const answer = solve(c);
    expect((await t.send(other, { ...GOOD, _cap: answer })).status).toBe(400); // bound to its own form
    const ok = await t.send(id, { ...GOOD, _cap: answer }); expect(ok.status).toBe(200); expect(t.count(id, "ok")).toBe(1);
    const again = await t.send(id, { ...GOOD, message: "again", _cap: answer }); expect(again.status).toBe(400); expect((await again.json()).captcha).toBe(true);
    const c2 = await (await t.challenge(id)).json(); const a2 = solve(c2);
    const realNow = Date.now; Date.now = () => realNow() + 11 * 60_000; try { expect((await t.send(id, { ...GOOD, message: "late", _cap: a2 })).status).toBe(400); } finally { Date.now = realNow; }
    expect(t.count(id, "ok")).toBe(1); expect(t.count(id, "spam")).toBe(0);
    expect((t.db.prepare("SELECT SUM(n) AS n FROM form_blocked WHERE kind='captcha'").get() as any).n).toBe(5);
  });
  it("only serves challenges for forms that use it", async () => {
    const t = await boot(); const id = await t.add();
    expect((await t.challenge(id)).status).toBe(404); // default is off
    await setup(t, { captchaDefault: "selfhosted" }); expect((await t.challenge(id)).status).toBe(200);
    expect((await t.challenge("f_" + "0".repeat(20))).status).toBe(404);
    const off = await t.add({ captcha: "off" }); expect((await t.challenge(off)).status).toBe(404);
  });
});

describe("third-party providers", () => {
  const ready = async (provider: "turnstile" | "hcaptcha" = "turnstile") => { const t = await boot(); await setup(t, { [`${provider}Site`]: SITE, [`${provider}Secret`]: SECRET, captchaDefault: provider }); return t; };
  const field = { turnstile: "cf-turnstile-response", hcaptcha: "h-captcha-response" };
  for (const provider of ["turnstile", "hcaptcha"] as const) {
    it(`${provider}: stores an entry the provider accepts, and sends only the secret and the answer`, async () => {
      const t = await ready(provider); const id = await t.add(); const f = stubVerify(() => Response.json({ success: true }));
      expect((await t.send(id, { ...GOOD, [field[provider]]: "good-token" })).status).toBe(200);
      expect(t.count(id, "ok")).toBe(1);
      const [url, init] = f.mock.calls[0]; expect(String(url)).toContain(provider === "turnstile" ? "challenges.cloudflare.com" : "hcaptcha.com");
      const body = new URLSearchParams(String(init.body)); expect([...body.keys()].sort()).toEqual(["response", "secret"]); expect(body.get("secret")).toBe(SECRET); expect(body.get("response")).toBe("good-token");
    });
  }
  it("turns away a missing or refused answer so the visitor can try again, and stores nothing", async () => {
    const t = await ready(); const id = await t.add(); const f = stubVerify(() => Response.json({ success: false, "error-codes": ["invalid-input-response"] }));
    expect((await t.send(id)).status).toBe(400); expect(f).not.toHaveBeenCalled();
    const r = await t.send(id, { ...GOOD, "cf-turnstile-response": "bad" }); expect(r.status).toBe(400); expect((await r.json()).error).toMatch(/try again/i);
    expect(t.count(id, "ok") + t.count(id, "spam")).toBe(0);
  });
  it("flags the entry instead of rejecting it when the provider can't be reached", async () => {
    const t = await ready(); const id = await t.add();
    stubVerify(() => { throw new Error("offline"); }); expect((await t.send(id, { ...GOOD, "cf-turnstile-response": "x" })).status).toBe(200);
    stubVerify(() => new Response("oops", { status: 503 })); expect((await t.send(id, { ...GOOD, message: "b", "cf-turnstile-response": "x" })).status).toBe(200);
    stubVerify(() => Response.json({ success: false, "error-codes": ["invalid-input-secret"] })); expect((await t.send(id, { ...GOOD, message: "c", "cf-turnstile-response": "x" })).status).toBe(200); // our own wrong secret is not the visitor's fault
    expect(t.reasons(id)).toEqual(["captcha_unreachable", "captcha_unreachable", "captcha_unreachable"]); expect(t.count(id, "ok")).toBe(0);
  });
  it("gives up on a provider that never answers", async () => {
    const t = await ready(); const id = await t.add();
    stubVerify(() => new Promise((_r, rej) => setTimeout(() => rej(new DOMException("timeout", "TimeoutError")), 5)));
    expect((await t.send(id, { ...GOOD, "cf-turnstile-response": "x" })).status).toBe(200); expect(t.reasons(id)).toEqual(["captcha_unreachable"]);
  });
  it("does not enforce a provider that has no keys, and a form can opt out or pick its own provider", async () => {
    const t = await boot(); await setup(t, { captchaDefault: "turnstile", turnstileSite: SITE }); // no secret yet
    const id = await t.add(); expect((await t.send(id)).status).toBe(200);
    await setup(t, { turnstileSecret: SECRET }); stubVerify(() => Response.json({ success: true }));
    expect((await t.send(id, { ...GOOD, message: "x" })).status).toBe(400);
    const off = await t.add({ captcha: "off" }); expect((await t.send(off)).status).toBe(200);
    const own = await t.add({ captcha: "selfhosted" }); expect((await t.send(own)).status).toBe(400);
  });
});

describe("theme output", () => {
  const theme = () => applyCommand(createTheme("C", "c"), { op: "addSection", page: "home", type: "contact" });
  const html = (opts: Parameters<typeof buildTheme>[1]) => [...buildTheme(theme(), opts).files.entries()].filter(([k]) => k.endsWith(".hbs")).map(([, v]) => String(v)).join("\n");
  it("draws the widget for the provider that protects the form and never includes a secret", () => {
    expect(html({ formEndpoint: "https://ed.example.com" })).not.toContain("data-gb-captcha");
    const tf = html({ formEndpoint: "https://ed.example.com", captcha: { default: "turnstile", sites: { turnstile: SITE } } });
    expect(tf).toContain(`data-gb-captcha="turnstile" data-sitekey="${SITE}" data-src="https://challenges.cloudflare.com/`); expect(tf).not.toContain(SECRET);
    expect(html({ captcha: { default: "turnstile", sites: {} } })).not.toContain("data-gb-captcha"); // no site key, no widget
    const sh = html({ formEndpoint: "https://ed.example.com", captcha: { default: "selfhosted", sites: {} } });
    expect(sh).toContain('data-gb-captcha="selfhosted"'); expect(sh).toContain('name="_cap"'); expect(sh).not.toMatch(/https:\/\/(challenges\.cloudflare|js\.hcaptcha)/);
  });
  it("loads a provider's script from the theme's client script only, and still passes the Ghost validator", async () => {
    const built = buildTheme(theme(), { formEndpoint: "https://ed.example.com", captcha: { default: "hcaptcha", sites: { hcaptcha: SITE } } });
    expect(html({ captcha: { default: "hcaptcha", sites: { hcaptcha: SITE } } })).not.toMatch(/<script[^>]*hcaptcha/);
    const js = [...built.files.entries()].filter(([k]) => k.endsWith(".js")).map(([, v]) => String(v)).join("\n");
    expect(js).not.toMatch(/hcaptcha\.com|cloudflare\.com/); // a theme without a CAPTCHA never names another host
    expect(html({ captcha: { default: "hcaptcha", sites: { hcaptcha: SITE } } })).toContain('data-src="https://js.hcaptcha.com/1/api.js');
    const r = await validateTheme(built.files); expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
  });
});
