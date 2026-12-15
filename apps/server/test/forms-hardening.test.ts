import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { clientIpOf, isPrivateAddress, parseTrustProxy } from "../src/clientip.ts";

const GOOD = { name: "Ada Lovelace", email: "ada@example.com", message: "Hello there" };

async function boot(trustProxy: boolean | "cloudflare" = true) {
  const dir = mkdtempSync(join(tmpdir(), "gb-hard-")); const db = openDb(join(dir, "t.db")); const kek = randomBytes(32);
  const mk = () => createApp({ db, kek, dataDir: dir, trustProxy, publicUrl: "https://edit.example.com", mailer: async () => {} });
  const app = mk(); let cookie = "";
  const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json";
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  await api("PUT", "/api/settings/smtp", { host: "smtp.example.com", port: 587, security: "starttls", user: "u", from: "vestment@example.com", password: "p" });
  const theme = await (await api("POST", "/api/themes", { name: "Forms" })).json();
  const add = async (type = "contact") => (await (await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "home", type, settings: {} }] })).json()).theme.pages.home.at(-1);
  const send = (a: { request: typeof app.request }, formId: string, ip: string, body: unknown = GOOD, h: Record<string, string> = {}) =>
    a.request(`/f/${formId}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", "x-forwarded-for": ip, ...h }, body: JSON.stringify(body) });
  const blockedRows = () => db.prepare("SELECT form_id, kind, n FROM form_blocked ORDER BY form_id, kind").all() as any[];
  return { app, mk, api, db, theme, add, send, blockedRows };
}
const ipN = (i: number) => `10.1.${Math.floor(i / 250)}.${i % 250}`;

describe("form flood protection", () => {
  it("blocks one address after 30 requests per minute while other addresses keep working", async () => {
    const t = await boot(); const id = (await t.add()).settings.formId;
    for (let i = 0; i < 5; i++) expect((await t.send(t.app, id, "9.9.9.9")).status).toBe(200);
    expect((await t.send(t.app, id, "9.9.9.9")).status).toBe(429);
    expect((await t.send(t.app, id, "9.9.9.10")).status).toBe(200);
    // the address limit also applies across forms (junk ids are cheap to make up, but they never create per-form counters)
    for (let i = 0; i < 30; i++) await t.send(t.app, "f_" + "0".repeat(20), "7.7.7.7");
    expect((await t.send(t.app, id, "7.7.7.7")).status).toBe(429);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM rate_hits WHERE key LIKE 'f:%:f_000%' OR key='g:f_00000000000000000000'").get()).toMatchObject({ n: 0 });
  });
  it("limits one form across many addresses, then recovers in the next minute", async () => {
    const t = await boot(); const id = (await t.add()).settings.formId; let ok = 0, limited = 0;
    for (let i = 0; i < 80; i++) { const r = await t.send(t.app, id, ipN(i)); if (r.status === 200) ok++; else if (r.status === 429) limited++; }
    expect(ok).toBe(60); expect(limited).toBe(20);
    expect(t.blockedRows()).toEqual([{ form_id: id, kind: "rate_limited", n: 20 }]);
    t.db.prepare("UPDATE rate_hits SET win = win - 2").run(); expect((await t.send(t.app, id, ipN(200))).status).toBe(200);
  });
  it("keeps counters across a restart", async () => {
    const t = await boot(); const id = (await t.add()).settings.formId;
    for (let i = 0; i < 5; i++) await t.send(t.app, id, "9.9.9.9");
    const again = t.mk(); expect((await t.send(again, id, "9.9.9.9")).status).toBe(429);
  });
  it("counts honeypot hits per form and day", async () => {
    const t = await boot(); const id = (await t.add()).settings.formId;
    expect((await t.send(t.app, id, "9.9.9.9", { ...GOOD, _hp: "x" })).status).toBe(200);
    expect(t.blockedRows()).toEqual([{ form_id: id, kind: "honeypot", n: 1 }]);
  });
  it("rejects a chunked body over the cap without reading all of it", async () => {
    const t = await boot(); const id = (await t.add()).settings.formId; let pulls = 0;
    const body = new ReadableStream<Uint8Array>({ pull(ctl) { pulls++; ctl.enqueue(new Uint8Array(5000).fill(97)); } });
    const r = await t.app.request(`/f/${id}`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" }, body, duplex: "half" } as any);
    expect(r.status).toBe(413); expect(pulls).toBeLessThan(20);
  });
  it("sees theme saves: a form added later is found, a removed one is not", async () => {
    const t = await boot(); const a = (await t.add()).settings.formId; expect((await t.send(t.app, a, "9.9.9.9")).status).toBe(200);
    const b = (await t.add()).settings.formId; expect((await t.send(t.app, b, "9.9.9.9")).status).toBe(200);
    await t.api("POST", `/api/themes/${t.theme.id}/undo`); expect((await t.send(t.app, b, "9.9.9.8")).status).toBe(404);
    expect((await t.send(t.app, a, "9.9.9.8")).status).toBe(200);
  });
});

describe("client address", () => {
  const ctx = (headers: Record<string, string>, peer?: string) => ({ env: peer ? { incoming: { socket: { remoteAddress: peer } } } : {}, req: { header: (k: string) => headers[k.toLowerCase()] } }) as any;
  it("trusts CF-Connecting-IP only in cloudflare mode and from a private peer", () => {
    const h = { "cf-connecting-ip": "203.0.113.5", "x-forwarded-for": "1.2.3.4" };
    expect(clientIpOf(ctx(h, "172.18.0.3"), "cloudflare")).toBe("203.0.113.5");
    expect(clientIpOf(ctx(h), "cloudflare")).toBe("203.0.113.5");
    expect(clientIpOf(ctx(h, "198.51.100.7"), "cloudflare")).toBe("198.51.100.7");
    expect(clientIpOf(ctx(h, "172.18.0.3"), true)).toBe("1.2.3.4");
    expect(clientIpOf(ctx(h, "172.18.0.3"), false)).toBe("172.18.0.3");
    expect(clientIpOf(ctx({ "x-forwarded-for": "1.2.3.4" }, "172.18.0.3"), "cloudflare")).toBe("172.18.0.3");
  });
  it("knows private addresses and parses the setting", () => {
    for (const a of ["127.0.0.1", "::1", "10.0.0.2", "172.31.1.1", "192.168.1.1", "::ffff:172.18.0.2", "fd12::1"]) expect(isPrivateAddress(a)).toBe(true);
    for (const a of ["8.8.8.8", "172.32.0.1", "2001:db8::1"]) expect(isPrivateAddress(a)).toBe(false);
    expect([parseTrustProxy("cloudflare"), parseTrustProxy("1"), parseTrustProxy("0"), parseTrustProxy(undefined)]).toEqual(["cloudflare", true, false, false]);
  });
});

describe("spam folder and per-form settings", () => {
  const token = async (t: Awaited<ReturnType<typeof boot>>, id: string) => { const j = await (await t.app.request(`/f/${id}/t`, { headers: { "x-forwarded-for": "8.8.8.8" } })).json(); return { fresh: j.t as string }; };
  const rows = (t: Awaited<ReturnType<typeof boot>>, id: string, status: string) => t.db.prepare("SELECT spam_reason AS r FROM submissions WHERE form_id=? AND status=? ORDER BY created, id").all(id, status) as { r: string | null }[];
  const ip = (() => { let i = 100; return () => ipN(i++); })();
  // The token's age comes from the clock, so a test moves the clock forward instead of waiting.
  it("stores a clean, slow post as an entry and counts it", async () => {
    const t = await boot(); const id = (await t.add()).settings.formId; const tk = await token(t, id);
    expect(tk.fresh).toMatch(/^\d+\.[a-f0-9]{32}$/);
    const realNow = Date.now; Date.now = () => realNow() + 5000; try { expect((await t.send(t.app, id, ip(), { ...GOOD, _t: tk.fresh })).status).toBe(200); } finally { Date.now = realNow; }
    expect(rows(t, id, "ok")).toHaveLength(1); expect(rows(t, id, "spam")).toHaveLength(0);
  });
  it("flags a post sent too fast, a JSON post without a token, and a forged token, but still answers success", async () => {
    const t = await boot(); const id = (await t.add()).settings.formId; const tk = await token(t, id);
    expect((await t.send(t.app, id, ip(), { ...GOOD, _t: tk.fresh })).status).toBe(200);
    expect((await t.send(t.app, id, ip(), { ...GOOD, message: "no token" })).status).toBe(200);
    expect((await t.send(t.app, id, ip(), { ...GOOD, message: "forged", _t: "1700000000000." + "0".repeat(32) })).status).toBe(200);
    const other = (await t.add()).settings.formId; const tk2 = await token(t, other);
    expect((await t.send(t.app, id, ip(), { ...GOOD, message: "wrong form", _t: tk2.fresh })).status).toBe(200);
    expect(rows(t, id, "spam").map((r) => r.r)).toEqual(["too_fast", "no_token", "bad_token", "bad_token"]); expect(rows(t, id, "ok")).toHaveLength(0);
  });
  it("accepts a post without script (form-encoded, no token) unless another check trips", async () => {
    const t = await boot(); const id = (await t.add()).settings.formId;
    const form = (m: string) => t.app.request(`/f/${id}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json", "x-forwarded-for": ip() }, body: new URLSearchParams({ ...GOOD, message: m }).toString() });
    expect((await form("Hello")).status).toBe(200); expect((await form("see http://a.co http://b.co http://c.co")).status).toBe(200);
    expect(rows(t, id, "ok")).toHaveLength(1); expect(rows(t, id, "spam").map((r) => r.r)).toEqual(["links"]);
  });
  it("flags an identical payload from the same address within an hour", async () => {
    const t = await boot(); const id = (await t.add()).settings.formId; const addr = ip();
    const form = () => t.app.request(`/f/${id}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json", "x-forwarded-for": addr }, body: new URLSearchParams(GOOD).toString() });
    await form(); await form();
    expect(rows(t, id, "ok")).toHaveLength(1); expect(rows(t, id, "spam").map((r) => r.r)).toEqual(["duplicate"]);
  });
  it("leaves waitlists unchecked by default and gives every form safe defaults", async () => {
    const t = await boot(); const wl = (await t.add("waitlist")).settings.formId;
    expect((await t.send(t.app, wl, ip(), { email: "a@b.co" })).status).toBe(200); expect(rows(t, wl, "ok")).toHaveLength(1);
    const off = (await t.add("contact")).settings; expect(off.spamChecks).toBe("auto"); expect(off.entryCap).toBe(10000); expect(off.rateLimitPerMinute).toBe(60); expect(off.minSeconds).toBe(2); expect(off.maxLinks).toBe(2);
  });
  it("makes room for real visitors by evicting the oldest spam first, then refuses", async () => {
    const t = await boot(); const sec = await t.add(); const id = sec.settings.formId;
    await t.api("POST", `/api/themes/${t.theme.id}/commands`, { commands: [{ op: "updateSection", id: sec.id, settings: { entryCap: 100, spamChecks: "off" } }] });
    const ins = t.db.prepare("INSERT INTO submissions(id,form_id,theme_id,data,created,status,spam_reason) VALUES(?,?,?,?,?,?,?)");
    const tid = (t.db.prepare("SELECT id FROM themes LIMIT 1").get() as any).id;
    for (let i = 0; i < 100; i++) ins.run("e" + i, id, tid, "{}", 1000 + i, i < 3 ? "spam" : "ok", i < 3 ? "links" : null);
    expect((await t.send(t.app, id, ip())).status).toBe(200);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE form_id=? AND status='spam'").get(id)).toMatchObject({ n: 2 });
    expect(t.db.prepare("SELECT 1 FROM submissions WHERE id='e0'").get()).toBeUndefined();
    for (let i = 0; i < 3; i++) await t.send(t.app, id, ip());
    expect((await t.send(t.app, id, ip())).status).toBe(429);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE form_id=?").get(id)).toMatchObject({ n: 100 });
  });
  it("keeps spam out of counts, digests, the API and the export, and lets the owner restore, mark and delete it", async () => {
    const t = await boot(); const sec = await t.add(); const id = sec.settings.formId;
    await t.send(t.app, id, ip(), { ...GOOD, message: "x" }); // no token: spam
    const spam = await (await t.api("GET", `/api/forms/${id}/submissions?status=spam`)).json();
    expect(spam.total).toBe(1); expect(spam.items[0].reason).toBe("no_token");
    expect((await (await t.api("GET", `/api/forms/${id}/submissions`)).json()).total).toBe(0);
    expect(await (await t.api("GET", `/api/themes/${t.theme.id}/forms`)).json()).toEqual([expect.objectContaining({ count: 0, spam: 1 })]);
    expect((await (await t.api("GET", `/api/v1/forms/${id}/submissions`)).json()).items).toHaveLength(0);
    expect(await (await t.api("GET", `/api/forms/${id}/export.csv`)).text()).not.toContain("Ada"); expect(await (await t.api("GET", `/api/forms/${id}/export.csv?spam=1`)).text()).toContain("Ada");
    const sid = spam.items[0].id;
    expect((await t.api("POST", `/api/forms/${id}/submissions/${sid}/not-spam`)).status).toBe(200); expect((await (await t.api("GET", `/api/forms/${id}/submissions`)).json()).total).toBe(1);
    expect((await t.api("POST", `/api/forms/${id}/submissions/${sid}/spam`)).status).toBe(200); expect(rows(t, id, "spam").map((r) => r.r)).toEqual(["manual"]);
    expect(await (await t.api("DELETE", `/api/forms/${id}/spam`)).json()).toEqual({ removed: 1 }); expect(rows(t, id, "spam")).toHaveLength(0);
  });
});
