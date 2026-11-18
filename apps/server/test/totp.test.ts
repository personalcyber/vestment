import { describe, it, expect } from "vitest";
import { boot, setupOwner, PW } from "./helpers.ts";
import { base32Decode, totpCode, verifyTotp, newRecoveryCodes, otpauthUri } from "../src/totp.ts";

const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890", the RFC 6238 test key

describe("TOTP primitives", () => {
  it("matches the RFC 6238 test vectors (6 digits)", () => {
    for (const [t, want] of [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"]] as const) expect(totpCode(SECRET, Math.floor(t / 30)), String(t)).toBe(want);
    expect(base32Decode(SECRET).toString()).toBe("12345678901234567890");
  });
  it("accepts one step either side, rejects two, and rejects a code that was already used", () => {
    const now = 1_700_000_000_000; const step = Math.floor(now / 30_000);
    for (const s of [step - 1, step, step + 1]) expect(verifyTotp(SECRET, totpCode(SECRET, s), now, null).ok).toBe(true);
    for (const s of [step - 2, step + 2]) expect(verifyTotp(SECRET, totpCode(SECRET, s), now, null).ok).toBe(false);
    const first = verifyTotp(SECRET, totpCode(SECRET, step), now, null); expect(first.ok).toBe(true);
    expect(verifyTotp(SECRET, totpCode(SECRET, step), now, first.step).ok).toBe(false);               // replay
    expect(verifyTotp(SECRET, totpCode(SECRET, step + 1), now, first.step).ok).toBe(true);           // the next step is fine
    expect(verifyTotp(SECRET, "12345", now, null).ok).toBe(false); expect(verifyTotp(SECRET, "abcdef", now, null).ok).toBe(false);
  });
  it("makes ten look-alike-free recovery codes and a standard otpauth address", () => {
    const codes = newRecoveryCodes(); expect(codes).toHaveLength(10); expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[a-hjkmnp-z2-9]{5}-[a-hjkmnp-z2-9]{5}$/);
    expect(otpauthUri("Ghostbuilder", "pat@x", SECRET)).toBe(`otpauth://totp/Ghostbuilder:pat%40x?secret=${SECRET}&issuer=Ghostbuilder&algorithm=SHA1&digits=6&period=30`);
  });
});

async function enrolled(clock: { t: number }) {
  const b = boot({ clock: () => clock.t }); const { c, id } = await setupOwner(b);
  const begin = await c.json("POST", "/api/auth/totp/begin"); const code = () => totpCode(begin.secret, Math.floor(clock.t / 30_000));
  const done = await c.json("POST", "/api/auth/totp/confirm", { code: code() });
  return { b, c, id, secret: begin.secret as string, codes: done.recoveryCodes as string[], code, begin };
}

describe("TOTP enrolment and sign-in", () => {
  it("enrols with a right code, shows recovery codes once, and stores the secret encrypted", async () => {
    const clock = { t: Date.now() }; const b = boot({ clock: () => clock.t }); const { c, id } = await setupOwner(b);
    const begin = await c.json("POST", "/api/auth/totp/begin"); expect(begin.otpauthUri).toContain(begin.secret); expect(begin.qrSvg).toContain("<svg");
    expect((await c.req("POST", "/api/auth/totp/confirm", { code: "000000" })).status).toBe(400);
    const done = await c.json("POST", "/api/auth/totp/confirm", { code: totpCode(begin.secret, Math.floor(clock.t / 30_000)) }); expect(done.recoveryCodes).toHaveLength(10);
    expect((b.db.prepare("SELECT totp_secret_enc FROM users WHERE id=?").get(id) as any).totp_secret_enc).toMatch(/^v1\./);
    const sec = await c.json("GET", "/api/auth/security"); expect(sec).toMatchObject({ totp: true, recoveryLeft: 10 });
    const everything = JSON.stringify([sec, b.db.prepare("SELECT * FROM audit").all(), b.db.prepare("SELECT * FROM users").all()]);
    expect(everything).not.toContain(begin.secret); for (const rc of done.recoveryCodes) expect(everything).not.toContain(rc);
    expect((await c.req("POST", "/api/auth/totp/begin")).status).toBe(409);
  });
  it("asks for the second step after the password, with no session until it is done", async () => {
    const clock = { t: Date.now() }; const e = await enrolled(clock); const c = e.b.client();
    const r = await c.req("POST", "/api/auth/login", { username: "owner", password: PW }); const j = await r.json();
    expect(j).toMatchObject({ mfaRequired: true }); expect(r.headers.get("set-cookie")).toBeNull(); expect((await c.req("GET", "/api/themes")).status).toBe(401);
    clock.t += 31_000; // the code used to enrol is spent: use the next step
    const ok = await c.req("POST", "/api/auth/login/mfa", { challenge: j.challenge, code: e.code() }); expect(ok.status).toBe(200); expect((await c.req("GET", "/api/auth/me").then((x) => x.json()))).toMatchObject({ method: "password+totp" });
    expect((await c.req("POST", "/api/auth/login/mfa", { challenge: j.challenge, code: e.code() })).status).toBe(401); // the challenge works once
  });
  it("expires the challenge after five minutes and locks it after five wrong codes", async () => {
    const clock = { t: Date.now() }; const e = await enrolled(clock); const login = async () => (await e.b.client().req("POST", "/api/auth/login", { username: "owner", password: PW }).then((r) => r.json())).challenge as string;
    const c = e.b.client(); let ch = await login(); clock.t += 5 * 60_000 + 1000; expect((await c.req("POST", "/api/auth/login/mfa", { challenge: ch, code: e.code() })).status).toBe(401);
    ch = await login(); for (let i = 0; i < 5; i++) expect((await c.req("POST", "/api/auth/login/mfa", { challenge: ch, code: "000000" })).status).toBe(401);
    expect((await c.req("POST", "/api/auth/login/mfa", { challenge: ch, code: e.code() })).status).toBe(401);
  });
  it("accepts each recovery code once", async () => {
    const clock = { t: Date.now() }; const e = await enrolled(clock);
    const ch = async () => (await e.b.client().req("POST", "/api/auth/login", { username: "owner", password: PW }).then((r) => r.json())).challenge as string; const c = e.b.client();
    const r1 = await c.req("POST", "/api/auth/login/mfa", { challenge: await ch(), recoveryCode: e.codes[0].toUpperCase() }); expect(r1.status).toBe(200); expect((await r1.json()).recoveryLeft).toBe(9);
    expect((await c.req("POST", "/api/auth/login/mfa", { challenge: await ch(), recoveryCode: e.codes[0] })).status).toBe(401);
    expect((await e.b.db.prepare("SELECT action FROM audit WHERE action='auth.mfa.recovery_used'").all()).length).toBe(1);
  });
  it("keeps TOTP when the password changes, and needs a recent sign-in plus a code to turn it off", async () => {
    const clock = { t: Date.now() }; const e = await enrolled(clock);
    expect((await e.c.req("POST", "/api/auth/password", { current: PW, next: "a brand new long password" })).status).toBe(200); expect((e.b.db.prepare("SELECT totp_secret_enc FROM users WHERE id=?").get(e.id) as any).totp_secret_enc).toMatch(/^v1\./);
    clock.t += 10 * 60_000; const r = await e.c.req("DELETE", "/api/auth/totp"); expect(r.status).toBe(403); expect((await r.json()).code).toBe("reauth_required");
    expect((await e.c.req("POST", "/api/auth/reauth", { password: "a brand new long password" })).status).toBe(403); // a code is required too
    expect((await e.c.req("POST", "/api/auth/reauth", { password: "a brand new long password", recoveryCode: e.codes[1] })).status).toBe(200);
    expect((await e.c.req("DELETE", "/api/auth/totp")).status).toBe(200); expect((await e.c.json("GET", "/api/auth/security")).totp).toBe(false);
  });
});
