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
  const mk = () => createApp({ db, kek, dataDir: dir, trustProxy });
  const app = mk(); let cookie = "";
  const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json";
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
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
