import type { Context, Hono } from "hono";
import QRCode from "qrcode";
import { z } from "zod";
import type { DatabaseSync } from "node:sqlite";
import { decrypt, encrypt, sha256, verifyPassword } from "./crypto.ts";
import { HttpError } from "./errors.ts";
import type { Auth, Principal } from "./auth.ts";
import { newId } from "./users.ts";
import { newRecoveryCodes, newTotpSecret, normalizeRecovery, otpauthUri, verifyTotp } from "./totp.ts";

type Deps = { app: Hono; db: DatabaseSync; kek: Buffer; auth: Auth; audit: (actor: string, action: string, detail?: unknown) => void; principalOf: (c: Context) => Principal; issuer: string };
const aad = (id: string) => `user:${id}:totp`;

export function mountMfaRoutes(d: Deps) {
  const { app, db, kek, auth, audit, principalOf } = d;
  const one = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as any | undefined; const run = (sql: string, ...p: any[]) => db.prepare(sql).run(...p);
  const secretOf = (u: { id: string; totp_secret_enc: string }) => decrypt(kek, u.totp_secret_enc, aad(u.id));
  const storeRecovery = (userId: string) => { const codes = newRecoveryCodes(); run("DELETE FROM recovery_codes WHERE user_id=?", userId); for (const c of codes) run("INSERT INTO recovery_codes(user_id,code_hash,used) VALUES(?,?,0)", userId, sha256(normalizeRecovery(c))); return codes; };

  /** Check a code (or a recovery code) for a user; on success remember the step so the same code cannot be used twice. */
  const checkSecondFactor = (userId: string, o: { code?: string; recoveryCode?: string }): "totp" | "recovery" | null => {
    const u = one("SELECT id,totp_secret_enc,totp_last_step FROM users WHERE id=?", userId); if (!u?.totp_secret_enc) return null;
    if (o.code) { const v = verifyTotp(secretOf(u), o.code, auth.now(), u.totp_last_step ?? null); if (v.ok) { run("UPDATE users SET totp_last_step=? WHERE id=?", v.step, userId); return "totp"; } }
    if (o.recoveryCode) { const h = sha256(normalizeRecovery(o.recoveryCode)); const r = run("UPDATE recovery_codes SET used=1 WHERE user_id=? AND code_hash=? AND used=0", userId, h); if (Number(r.changes) === 1) return "recovery"; }
    return null;
  };

  app.post("/api/auth/login/mfa", async (c) => {
    const b = z.object({ challenge: z.string(), code: z.string().max(20).optional(), recoveryCode: z.string().max(30).optional() }).parse(await c.req.json());
    const ch = one("SELECT * FROM login_challenges WHERE id=? AND kind='mfa'", b.challenge);
    if (!ch || ch.expires < auth.now() || ch.tries >= 5) { if (ch) run("DELETE FROM login_challenges WHERE id=?", ch.id); return c.json({ error: "That sign-in took too long. Start again." }, 401); }
    const user = one("SELECT id,username,status FROM users WHERE id=?", ch.user_id);
    const how = user?.status === "active" ? checkSecondFactor(ch.user_id, b) : null;
    if (!how) { run("UPDATE login_challenges SET tries=tries+1 WHERE id=?", ch.id); audit(user?.username ?? "anon", "auth.mfa.failed"); return c.json({ error: "That code is not right" }, 401); }
    run("DELETE FROM login_challenges WHERE id=?", ch.id);
    const p = auth.issueSession(c, ch.user_id, "password+totp"); auth.markAuthed(p.sessionId!);
    audit(p.username, "auth.login", { method: "password+totp", recovery: how === "recovery" });
    if (how === "recovery") audit(p.username, "auth.mfa.recovery_used");
    return c.json({ ok: true, recoveryLeft: (one("SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id=? AND used=0", ch.user_id)?.n as number) ?? 0 });
  });

  app.post("/api/auth/totp/begin", async (c) => {
    const p = principalOf(c); const u = one("SELECT id,username,totp_secret_enc FROM users WHERE id=?", p.userId);
    if (u.totp_secret_enc) return c.json({ error: "Two-step verification is already on" }, 409);
    const secret = newTotpSecret(); run("DELETE FROM login_challenges WHERE user_id=? AND kind='totp_enrol'", p.userId);
    run("INSERT INTO login_challenges(id,user_id,kind,expires,data) VALUES(?,?,?,?,?)", newId("c"), p.userId, "totp_enrol", auth.now() + 15 * 60_000, encrypt(kek, secret, aad(p.userId)));
    const uri = otpauthUri(d.issuer, u.username, secret);
    return c.json({ secret, otpauthUri: uri, qrSvg: await QRCode.toString(uri, { type: "svg", margin: 1 }) });
  });
  app.post("/api/auth/totp/confirm", async (c) => {
    const p = principalOf(c); const b = z.object({ code: z.string().max(20) }).parse(await c.req.json());
    const ch = one("SELECT * FROM login_challenges WHERE user_id=? AND kind='totp_enrol'", p.userId);
    if (!ch || ch.expires < auth.now()) return c.json({ error: "Start again: scan a new code" }, 400);
    const secret = decrypt(kek, ch.data, aad(p.userId)); const v = verifyTotp(secret, b.code, auth.now(), null);
    if (!v.ok) return c.json({ error: "That code is not right" }, 400);
    run("UPDATE users SET totp_secret_enc=?, totp_last_step=? WHERE id=?", encrypt(kek, secret, aad(p.userId)), v.step, p.userId); run("DELETE FROM login_challenges WHERE id=?", ch.id);
    const codes = storeRecovery(p.userId); if (p.sessionId) run("UPDATE sessions SET method=? WHERE id=?", "password+totp", p.sessionId); audit(p.username, "mfa.totp.enabled");
    return c.json({ ok: true, recoveryCodes: codes });
  });
  app.delete("/api/auth/totp", (c) => {
    const p = principalOf(c); auth.requireRecentAuth(p);
    run("UPDATE users SET totp_secret_enc=NULL, totp_last_step=NULL WHERE id=?", p.userId); run("DELETE FROM recovery_codes WHERE user_id=?", p.userId);
    audit(p.username, "mfa.totp.disabled"); return c.json({ ok: true });
  });
  app.post("/api/auth/recovery/regenerate", (c) => {
    const p = principalOf(c); auth.requireRecentAuth(p);
    if (!one("SELECT totp_secret_enc FROM users WHERE id=?", p.userId)?.totp_secret_enc) return c.json({ error: "Turn on two-step verification first" }, 409);
    audit(p.username, "mfa.recovery.regenerated"); return c.json({ recoveryCodes: storeRecovery(p.userId) });
  });
  /** Everything the security page shows: methods on, sessions, recovery codes left. */
  app.get("/api/auth/security", (c) => {
    const p = principalOf(c); const u = one("SELECT pw_hash,totp_secret_enc FROM users WHERE id=?", p.userId);
    return c.json({ password: !!u.pw_hash, totp: !!u.totp_secret_enc, recoveryLeft: (one("SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id=? AND used=0", p.userId)?.n as number) ?? 0,
      passkeys: db.prepare("SELECT id,name,created,last_used AS lastUsed FROM passkeys WHERE user_id=? ORDER BY created").all(p.userId),
      sessions: auth.listSessions(p.userId).map((s: any) => ({ ...s, current: s.id === p.sessionId })) });
  });
  app.delete("/api/auth/sessions/:id", (c) => { const p = principalOf(c); auth.revokeSession(p.userId, c.req.param("id")); audit(p.username, "session.revoked", { sessionId: c.req.param("id") }); return c.json({ ok: true }); });
  app.post("/api/auth/sessions/revoke-others", (c) => { const p = principalOf(c); auth.revokeAll(p.userId, p.sessionId); audit(p.username, "session.revoked", { others: true }); return c.json({ ok: true }); });
  return { checkSecondFactor, hasSecondFactor: (userId: string) => !!one("SELECT totp_secret_enc FROM users WHERE id=?", userId)?.totp_secret_enc };
}
export { HttpError, verifyPassword };
