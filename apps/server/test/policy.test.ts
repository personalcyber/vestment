import { describe, it, expect } from "vitest";
import { boot, setupOwner, addUser, PW } from "./helpers.ts";
import { totpCode } from "../src/totp.ts";
import { SoftKey } from "./softkey.ts";

async function enrolTotp(c: any, now = Date.now()) { const b = await c.json("POST", "/api/auth/totp/begin"); await c.json("POST", "/api/auth/totp/confirm", { code: totpCode(b.secret, Math.floor(now / 30_000)) }); return b.secret as string; }

describe("security policy", () => {
  it("has safe defaults and needs a recent sign-in to change", async () => {
    let t = Date.now(); const b = boot({ clock: () => t }); const { c } = await setupOwner(b);
    expect(await c.json("GET", "/api/settings/security")).toEqual({ requireMfa: "none", allowPassword: true, sessionIdleMinutes: 720, sessionAbsoluteDays: 7, lockoutThreshold: 5, lockoutMinutes: 15, auditRetentionDays: 365 });
    t += 6 * 60_000; expect((await c.req("PUT", "/api/settings/security", { lockoutThreshold: 3 })).status).toBe(403);
    await c.req("POST", "/api/auth/reauth", { password: PW }); expect((await c.req("PUT", "/api/settings/security", { lockoutThreshold: 3 })).status).toBe(200);
    expect((await c.req("PUT", "/api/settings/security", { lockoutThreshold: 1 })).status).toBe(400);
    expect((await (await addUser(b, "pat")).c.req("GET", "/api/settings/security")).status).toBe(403);
  });
  it("will not require MFA until an owner has a factor, then walks admins through enrolment", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); const adm = await addUser(b, "adm", "admin"); const pat = await addUser(b, "pat");
    const r = await owner.req("PUT", "/api/settings/security", { requireMfa: "admins" }); expect(r.status).toBe(409); expect((await r.json()).error).toMatch(/lock yourself out/);
    await enrolTotp(owner); expect((await owner.req("PUT", "/api/settings/security", { requireMfa: "admins" })).status).toBe(200);
    const blocked = await adm.c.req("GET", "/api/sites"); expect(blocked.status).toBe(403); expect((await blocked.json()).code).toBe("mfa_enrolment_required");
    expect(await adm.c.json("GET", "/api/auth/me")).toMatchObject({ needsEnrolment: true });
    expect((await adm.c.req("POST", "/api/auth/totp/begin")).status).toBe(200);
    await enrolTotp(adm.c, Date.now() + 31_000); expect((await adm.c.req("GET", "/api/sites")).status).toBe(200);
    expect((await pat.c.req("GET", "/api/sites")).status).toBe(200);                                       // plain users are not covered by "admins"
    expect((await owner.req("PUT", "/api/settings/security", { requireMfa: "everyone" })).status).toBe(200); expect((await pat.c.req("GET", "/api/sites")).status).toBe(403);
    expect((await b.client().req("GET", "/api/health")).status).toBe(200);
  });
  it("treats a passkey sign-in, or adding a passkey, as satisfying the policy", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); await enrolTotp(owner); await owner.req("PUT", "/api/settings/security", { requireMfa: "everyone" });
    const pat = await addUser(b, "pat"); expect((await pat.c.req("GET", "/api/sites")).status).toBe(403);
    const key = new SoftKey("localhost", "http://localhost"); const o = await pat.c.json("POST", "/api/auth/passkeys/register/options");
    expect((await pat.c.req("POST", "/api/auth/passkeys/register/verify", { challengeId: o.challengeId, response: key.register(o.options.challenge) })).status).toBe(200);
    expect((await pat.c.req("GET", "/api/sites")).status).toBe(200);
    const c2 = b.client(); await c2.req("POST", "/api/auth/login", { username: "pat", password: PW }); expect((await c2.req("GET", "/api/sites")).status).toBe(403); // password alone no longer enough
    const opt = await c2.json("POST", "/api/auth/passkeys/login/options"); await c2.req("POST", "/api/auth/passkeys/login/verify", { challengeId: opt.challengeId, response: key.authenticate(opt.options.challenge) }); expect((await c2.req("GET", "/api/sites")).status).toBe(200);
  });
  it("only switches passwords off when everyone has a passkey, and then refuses them", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); const pat = await addUser(b, "pat"); const key = new SoftKey("localhost", "http://localhost"); const key2 = new SoftKey("localhost", "http://localhost");
    const reg = async (c: any, k: SoftKey) => { const o = await c.json("POST", "/api/auth/passkeys/register/options"); return c.req("POST", "/api/auth/passkeys/register/verify", { challengeId: o.challengeId, response: k.register(o.options.challenge) }); };
    await reg(owner, key); const r = await owner.req("PUT", "/api/settings/security", { allowPassword: false }); expect(r.status).toBe(409); expect((await r.json()).error).toMatch(/pat/);
    await reg(pat.c, key2); expect((await owner.req("PUT", "/api/settings/security", { allowPassword: false })).status).toBe(200);
    const bad = await b.client().req("POST", "/api/auth/login", { username: "owner", password: PW }); expect(bad.status).toBe(401); expect(await bad.json()).toEqual({ error: "Invalid credentials" });
    const c3 = b.client(); const opt = await c3.json("POST", "/api/auth/passkeys/login/options"); expect((await c3.req("POST", "/api/auth/passkeys/login/verify", { challengeId: opt.challengeId, response: key.authenticate(opt.options.challenge) })).status).toBe(200);
  });
  it("applies lockout and session length changes to new sign-ins, and audits the change by key", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b);
    await owner.req("PUT", "/api/settings/security", { lockoutThreshold: 3, sessionAbsoluteDays: 1 });
    const c = b.client(); for (let i = 0; i < 3; i++) await c.req("POST", "/api/auth/login", { username: "owner", password: "wrong-password-1" });
    expect((await c.req("POST", "/api/auth/login", { username: "owner", password: PW })).status).toBe(429);
    const pat = await addUser(b, "pat"); const span = (b.db.prepare("SELECT expires - created AS span FROM sessions WHERE user_id=?").get(pat.id) as any).span; expect(span).toBeLessThanOrEqual(86_400_000 + 1000);
    const row = b.db.prepare("SELECT detail FROM audit WHERE action='policy.changed'").get() as any; expect(JSON.parse(row.detail).keys.sort()).toEqual(["lockoutThreshold", "sessionAbsoluteDays"]);
  });
});
