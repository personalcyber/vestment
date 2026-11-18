import type { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { appendAudit, chainHash, setAuditHead } from "./auditlog.ts";

export const newId = (prefix: string) => `${prefix}_${randomBytes(10).toString("hex")}`;

/** One-time, idempotent upgrade of a single-owner install: the owner becomes user #1, the lone API token and open sessions follow, and old audit rows are chained. */
export function migrateLegacyOwner(db: DatabaseSync): void {
  const owner = db.prepare("SELECT * FROM owner WHERE id=1").get() as { username: string; pw_hash: string; created: number } | undefined;
  let ownerId = (db.prepare("SELECT id FROM users WHERE role='owner' ORDER BY created LIMIT 1").get() as { id: string } | undefined)?.id;
  if (owner && !ownerId) {
    ownerId = newId("u");
    db.prepare("INSERT INTO users(id,username,display_name,role,pw_hash,status,created) VALUES(?,?,?,?,?,?,?)").run(ownerId, owner.username, owner.username, "owner", owner.pw_hash, "active", owner.created);
  }
  if (ownerId) {
    const tok = db.prepare("SELECT token_hash, created FROM api_token WHERE id=1").get() as { token_hash: string; created: number } | undefined;
    if (tok && !db.prepare("SELECT 1 FROM api_tokens WHERE token_hash=?").get(tok.token_hash))
      db.prepare("INSERT INTO api_tokens(id,user_id,name,token_hash,scope,created) VALUES(?,?,?,?,?,?)").run(newId("t"), ownerId, "Migrated token", tok.token_hash, "full", tok.created);
    db.prepare("UPDATE sessions SET user_id=? WHERE user_id IS NULL").run(ownerId);
    db.prepare("UPDATE themes SET created_by=? WHERE created_by IS NULL").run(ownerId);
  }
  const now = Date.now();
  for (const s of db.prepare("SELECT rowid AS r FROM sessions WHERE id IS NULL").all() as { r: number }[]) db.prepare("UPDATE sessions SET id=?, created=?, last_seen=?, method='password' WHERE rowid=?").run(newId("s"), now, now, s.r);
  // Chain every audit row that has no hash yet, oldest first, continuing from the last hashed row.
  let prev = (db.prepare("SELECT hash FROM audit WHERE hash IS NOT NULL ORDER BY id DESC LIMIT 1").get() as { hash: string } | undefined)?.hash ?? "";
  const rows = db.prepare("SELECT id,ts,actor,actor_user_id,action,detail,site_id,theme_id,outcome FROM audit WHERE hash IS NULL ORDER BY id").all() as any[];
  const upd = db.prepare("UPDATE audit SET outcome=?, prev_hash=?, hash=? WHERE id=?");
  for (const r of rows) { const outcome = r.outcome ?? "ok"; const h = chainHash(prev, { ...r, outcome }); upd.run(outcome, prev, h, r.id); prev = h; }
  if (prev) setAuditHead(db, prev);
}

/**
 * Recover an owner who is locked out (lost password and every second factor). Clears their password, authenticator app, recovery codes and passkeys,
 * signs them out everywhere, and returns a one-time link to choose a new password. Run from the server's own shell: `main.ts --reset-owner <username>`.
 */
export function resetOwner(db: DatabaseSync, username: string, baseUrl: string, hours = 72): string {
  const u = db.prepare("SELECT id FROM users WHERE username=? AND role='owner'").get(username) as { id: string } | undefined;
  if (!u) throw new Error(`There is no owner called "${username}"`);
  const token = `gbi_${randomBytes(32).toString("base64url")}`;
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE users SET pw_hash=NULL, totp_secret_enc=NULL, totp_last_step=NULL, status='active' WHERE id=?").run(u.id);
    for (const t of ["passkeys", "recovery_codes", "sessions"]) db.prepare(`DELETE FROM ${t} WHERE user_id=?`).run(u.id);
    db.prepare("UPDATE invites SET used=1 WHERE user_id=?").run(u.id);
    db.prepare("INSERT INTO invites(id,token_hash,user_id,role,grants,created_by,expires) VALUES(?,?,?,?,?,?,?)").run(newId("i"), createHash("sha256").update(token).digest("hex"), u.id, "owner", "[]", null, Date.now() + hours * 3_600_000);
    appendAudit(db, { ts: Date.now(), actor: "cli", action: "auth.reset.cli", detail: { userId: u.id }, actorUserId: null });
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  return `${baseUrl.replace(/\/+$/, "")}/?invite=${token}`;
}
