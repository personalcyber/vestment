import type { Context, Hono } from "hono";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { z } from "zod";
import type { DatabaseSync } from "node:sqlite";
import type { Auth, Principal } from "./auth.ts";
import { newId } from "./users.ts";

export interface RpConfig { rpId: string; origin: string; available: boolean; reason?: string }
/** Where passkeys are bound: from GHOSTBUILDER_RP_ID / GHOSTBUILDER_ORIGIN, else the public address, else the address the request came to. */
export function rpConfig(env: { rpId?: string; origin?: string }, publicUrl: string | undefined, requestUrl: string): RpConfig {
  let origin: URL; try { origin = new URL(env.origin ?? publicUrl ?? requestUrl); } catch { return { rpId: "", origin: "", available: false, reason: "The editor's public address is not a valid URL." }; }
  const host = origin.hostname; const rpId = env.rpId ?? host.replace(/^\[|\]$/g, "");
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
  const local = host === "localhost" || host.endsWith(".localhost");
  if (!(origin.protocol === "https:" || (origin.protocol === "http:" && local))) return { rpId, origin: origin.origin, available: false, reason: "Passkeys need a secure address (https, or localhost). Put the editor behind HTTPS and set GHOSTBUILDER_PUBLIC_URL." };
  if (isIp && !env.rpId) return { rpId, origin: origin.origin, available: false, reason: "Passkeys need a domain name, not an IP address." };
  return { rpId, origin: origin.origin, available: true };
}

type Deps = { app: Hono; db: DatabaseSync; auth: Auth; audit: (actor: string, action: string, detail?: unknown) => void; principalOf: (c: Context) => Principal; publicUrl?: string; env: { rpId?: string; origin?: string } };
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64url");

export function mountPasskeyRoutes(d: Deps) {
  const { app, db, auth, audit, principalOf } = d;
  const one = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as any | undefined; const run = (sql: string, ...p: any[]) => db.prepare(sql).run(...p);
  const rp = (c: Context) => rpConfig(d.env, d.publicUrl, c.req.url);
  const refuse = (c: Context, cfg: RpConfig) => c.json({ error: cfg.reason ?? "Passkeys are not available here" }, 400);
  const takeChallenge = (id: string, kind: string, userId?: string) => {
    const ch = one("SELECT * FROM login_challenges WHERE id=? AND kind=?", id, kind); if (ch) run("DELETE FROM login_challenges WHERE id=?", id); // single use, pass or fail
    return ch && ch.expires >= auth.now() && (!userId || ch.user_id === userId) ? (ch.data as string) : null;
  };

  app.get("/api/auth/passkeys/status", (c) => { const cfg = rp(c); return c.json({ available: cfg.available, ...(cfg.reason ? { reason: cfg.reason } : {}) }); });

  app.post("/api/auth/passkeys/register/options", async (c) => {
    const p = principalOf(c); const cfg = rp(c); if (!cfg.available) return refuse(c, cfg); auth.requireRecentAuth(p);
    const existing = db.prepare("SELECT credential_id, transports FROM passkeys WHERE user_id=?").all(p.userId) as any[];
    const options = await generateRegistrationOptions({ rpName: "Ghostbuilder", rpID: cfg.rpId, userName: p.username, userID: new TextEncoder().encode(p.userId), attestationType: "none",
      excludeCredentials: existing.map((x) => ({ id: x.credential_id, transports: x.transports ? JSON.parse(x.transports) : undefined })), authenticatorSelection: { residentKey: "required", userVerification: "required" } });
    const id = newId("c"); run("INSERT INTO login_challenges(id,user_id,kind,expires,data) VALUES(?,?,?,?,?)", id, p.userId, "pk_reg", auth.now() + 5 * 60_000, options.challenge);
    return c.json({ options, challengeId: id });
  });
  app.post("/api/auth/passkeys/register/verify", async (c) => {
    const p = principalOf(c); const cfg = rp(c); if (!cfg.available) return refuse(c, cfg);
    const b = z.object({ challengeId: z.string(), response: z.any(), name: z.string().trim().max(60).optional() }).parse(await c.req.json());
    const challenge = takeChallenge(b.challengeId, "pk_reg", p.userId); if (!challenge) return c.json({ error: "That took too long. Try again." }, 400);
    let v; try { v = await verifyRegistrationResponse({ response: b.response, expectedChallenge: challenge, expectedOrigin: cfg.origin, expectedRPID: cfg.rpId, requireUserVerification: true }); } catch (e) { return c.json({ error: "That passkey could not be verified" }, 400); }
    if (!v.verified) return c.json({ error: "That passkey could not be verified" }, 400);
    const cred = v.registrationInfo.credential;
    if (one("SELECT 1 FROM passkeys WHERE credential_id=?", cred.id)) return c.json({ error: "That passkey is already registered" }, 409);
    run("INSERT INTO passkeys(id,user_id,credential_id,public_key,counter,transports,name,created) VALUES(?,?,?,?,?,?,?,?)", newId("k"), p.userId, cred.id, cred.publicKey, cred.counter, cred.transports ? JSON.stringify(cred.transports) : null, b.name || "Passkey", auth.now());
    if (p.sessionId && p.method === "password") run("UPDATE sessions SET method=? WHERE id=?", "password+passkey", p.sessionId); // the passkey was just used with user verification
    audit(p.username, "passkey.added"); return c.json({ ok: true });
  });
  app.get("/api/auth/passkeys", (c) => c.json(db.prepare("SELECT id,name,created,last_used AS lastUsed FROM passkeys WHERE user_id=? ORDER BY created").all(principalOf(c).userId)));
  app.patch("/api/auth/passkeys/:id", async (c) => { const p = principalOf(c); const b = z.object({ name: z.string().trim().min(1).max(60) }).parse(await c.req.json()); run("UPDATE passkeys SET name=? WHERE id=? AND user_id=?", b.name, c.req.param("id"), p.userId); return c.json({ ok: true }); });
  app.delete("/api/auth/passkeys/:id", (c) => {
    const p = principalOf(c); auth.requireRecentAuth(p); const k = one("SELECT id FROM passkeys WHERE id=? AND user_id=?", c.req.param("id"), p.userId); if (!k) return c.json({ error: "Not found" }, 404);
    const u = one("SELECT pw_hash FROM users WHERE id=?", p.userId); const n = (one("SELECT COUNT(*) AS n FROM passkeys WHERE user_id=?", p.userId)?.n as number) ?? 0;
    if (!u.pw_hash && n <= 1) return c.json({ error: "This is your only way to sign in. Add another passkey or a password first." }, 409);
    run("DELETE FROM passkeys WHERE id=?", k.id); audit(p.username, "passkey.removed"); return c.json({ ok: true });
  });

  // ---- passwordless sign-in (public): discoverable credentials, no username typed ----
  app.post("/api/auth/passkeys/login/options", async (c) => {
    const cfg = rp(c); if (!cfg.available) return refuse(c, cfg);
    const options = await generateAuthenticationOptions({ rpID: cfg.rpId, userVerification: "required" });
    const id = newId("c"); run("INSERT INTO login_challenges(id,user_id,kind,expires,data) VALUES(?,?,?,?,?)", id, null, "pk_auth", auth.now() + 5 * 60_000, options.challenge);
    return c.json({ options, challengeId: id });
  });
  app.post("/api/auth/passkeys/login/verify", async (c) => {
    const cfg = rp(c); if (!cfg.available) return refuse(c, cfg); const deny = () => { audit("anon", "auth.login.failed", { method: "passkey" }); return c.json({ error: "Invalid credentials" }, 401); };
    const b = z.object({ challengeId: z.string(), response: z.any() }).parse(await c.req.json());
    const challenge = takeChallenge(b.challengeId, "pk_auth"); if (!challenge) return deny();
    const k = one("SELECT k.*, u.status FROM passkeys k JOIN users u ON u.id=k.user_id WHERE k.credential_id=?", String(b.response?.id ?? "")); if (!k || k.status !== "active") return deny();
    let v; try { v = await verifyAuthenticationResponse({ response: b.response, expectedChallenge: challenge, expectedOrigin: cfg.origin, expectedRPID: cfg.rpId, requireUserVerification: true,
      credential: { id: k.credential_id, publicKey: new Uint8Array(k.public_key), counter: k.counter, transports: k.transports ? JSON.parse(k.transports) : undefined } }); } catch { return deny(); }
    if (!v.verified) return deny();
    run("UPDATE passkeys SET counter=?, last_used=? WHERE id=?", v.authenticationInfo.newCounter, auth.now(), k.id);
    const p = auth.issueSession(c, k.user_id, "passkey"); auth.markAuthed(p.sessionId!); audit(p.username, "auth.login", { method: "passkey" });
    return c.json({ ok: true });
  });
}
export { b64 };
