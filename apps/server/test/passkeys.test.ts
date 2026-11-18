import { describe, it, expect } from "vitest";
import { boot, setupOwner, PW } from "./helpers.ts";
import { SoftKey } from "./softkey.ts";
import { rpConfig } from "../src/passkeyRoutes.ts";

describe("passkey relying-party config", () => {
  it("marks plain http on a LAN address as unavailable, and localhost or https as fine", () => {
    expect(rpConfig({}, "http://192.168.5.17:4747", "http://x/")).toMatchObject({ available: false });
    expect(rpConfig({}, "http://192.168.5.17:4747", "http://x/").reason).toMatch(/secure address/);
    expect(rpConfig({}, undefined, "http://localhost:4747/api/x")).toMatchObject({ available: true, rpId: "localhost", origin: "http://localhost:4747" });
    expect(rpConfig({}, "https://editor.example.com", "http://x/")).toMatchObject({ available: true, rpId: "editor.example.com", origin: "https://editor.example.com" });
    expect(rpConfig({}, "https://192.168.5.17", "http://x/")).toMatchObject({ available: false });
    expect(rpConfig({ rpId: "example.com", origin: "https://editor.example.com" }, undefined, "http://x/")).toMatchObject({ available: true, rpId: "example.com" });
  });
});

const ORIGIN = "http://localhost"; const RP = "localhost"; // app.request() uses http://localhost
async function register(c: any, key: SoftKey, name?: string) {
  const o = await c.json("POST", "/api/auth/passkeys/register/options"); return c.req("POST", "/api/auth/passkeys/register/verify", { challengeId: o.challengeId, response: key.register(o.options.challenge), name });
}
async function login(b: any, key: SoftKey, o: { origin?: string; counter?: number } = {}) {
  const c = b.client(); const opt = await c.json("POST", "/api/auth/passkeys/login/options"); const r = await c.req("POST", "/api/auth/passkeys/login/verify", { challengeId: opt.challengeId, response: key.authenticate(opt.options.challenge, o) }); return { c, r };
}

describe("passkeys", () => {
  it("says why they are unavailable on a plain-http LAN address, and refuses registration", async () => {
    const b = boot({ publicUrl: "http://192.168.5.17:4747" }); const { c } = await setupOwner(b);
    const st = await b.client().json("GET", "/api/auth/passkeys/status"); expect(st.available).toBe(false); expect(st.reason).toMatch(/secure address/);
    const r = await c.req("POST", "/api/auth/passkeys/register/options"); expect(r.status).toBe(400); expect((await r.json()).error).toMatch(/secure address/);
    expect((await b.client().req("POST", "/api/auth/passkeys/login/options")).status).toBe(400);
  });
  it("registers a passkey and signs in without a username or a second factor", async () => {
    const b = boot(); const { c } = await setupOwner(b); const key = new SoftKey(RP, ORIGIN);
    expect((await register(c, key, "Laptop")).status).toBe(200);
    expect(await c.json("GET", "/api/auth/passkeys")).toMatchObject([{ name: "Laptop" }]);
    const { c: c2, r } = await login(b, key); expect(r.status).toBe(200); expect(await c2.json("GET", "/api/auth/me")).toMatchObject({ username: "owner", method: "passkey" });
  });
  it("rejects a wrong origin, a duplicate credential, a cloned counter, and a reused challenge", async () => {
    const b = boot(); const { c } = await setupOwner(b); const key = new SoftKey(RP, ORIGIN);
    const o = await c.json("POST", "/api/auth/passkeys/register/options"); expect((await c.req("POST", "/api/auth/passkeys/register/verify", { challengeId: o.challengeId, response: key.register(o.options.challenge, "https://evil.example") })).status).toBe(400);
    expect((await register(c, key)).status).toBe(200); expect((await register(c, key)).status).toBe(409);
    expect((await login(b, key, { counter: 5 })).r.status).toBe(200);
    expect((await login(b, key, { counter: 3 })).r.status).toBe(401);                         // counter went backwards: a cloned key
    const c3 = b.client(); const opt = await c3.json("POST", "/api/auth/passkeys/login/options"); const resp = key.authenticate(opt.options.challenge, { counter: 9 });
    expect((await c3.req("POST", "/api/auth/passkeys/login/verify", { challengeId: opt.challengeId, response: resp })).status).toBe(200);
    expect((await b.client().req("POST", "/api/auth/passkeys/login/verify", { challengeId: opt.challengeId, response: resp })).status).toBe(401); // the challenge is spent
    expect((await login(b, key, { origin: "https://evil.example", counter: 20 })).r.status).toBe(401);
  });
  it("answers an unknown credential or a disabled user with the uniform login error", async () => {
    const b = boot(); const { c, id } = await setupOwner(b); const key = new SoftKey(RP, ORIGIN); await register(c, key);
    const stranger = await login(b, new SoftKey(RP, ORIGIN)); expect(stranger.r.status).toBe(401); expect(await stranger.r.json()).toEqual({ error: "Invalid credentials" });
    b.db.prepare("UPDATE users SET status='disabled' WHERE id=?").run(id); expect((await login(b, key, { counter: 7 })).r.status).toBe(401);
  });
  it("will not remove the only way to sign in, but will remove a spare", async () => {
    const b = boot(); const { c, id } = await setupOwner(b); const k1 = new SoftKey(RP, ORIGIN), k2 = new SoftKey(RP, ORIGIN); await register(c, k1); await register(c, k2);
    const list = await c.json("GET", "/api/auth/passkeys"); expect((await c.req("DELETE", `/api/auth/passkeys/${list[0].id}`)).status).toBe(200);
    b.db.prepare("UPDATE users SET pw_hash=NULL WHERE id=?").run(id); expect((await c.req("DELETE", `/api/auth/passkeys/${list[1].id}`)).status).toBe(409);
    expect((await c.json("GET", "/api/auth/passkeys")).length).toBe(1);
  });
  it("needs a recent sign-in to add a passkey, and a passkey login skips the TOTP step", async () => {
    let t = Date.now(); const b = boot({ clock: () => t }); const { c } = await setupOwner(b); t += 6 * 60_000;
    const r = await c.req("POST", "/api/auth/passkeys/register/options"); expect(r.status).toBe(403); expect((await r.json()).code).toBe("reauth_required");
    await c.req("POST", "/api/auth/reauth", { password: PW }); const key = new SoftKey(RP, ORIGIN); expect((await register(c, key)).status).toBe(200);
    b.db.prepare("UPDATE users SET totp_secret_enc='v1.x.y.z'").run(); expect((await login(b, key)).r.status).toBe(200);
  });
});
