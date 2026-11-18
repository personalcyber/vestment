import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { chainHash } from "../src/auditlog.ts";

/** A database as the previous release left it: single owner, one API token, plain sessions and audit rows. */
function legacy(): string {
  const file = join(mkdtempSync(join(tmpdir(), "gb-mig-")), "old.db"); const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE owner(id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL, pw_hash TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE sessions(token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE api_token(id INTEGER PRIMARY KEY CHECK(id=1), token_hash TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE sites(id TEXT PRIMARY KEY, name TEXT NOT NULL, ghost_url TEXT NOT NULL, admin_key_enc TEXT NOT NULL, staff_token_enc TEXT, created INTEGER NOT NULL);
    CREATE TABLE themes(id TEXT PRIMARY KEY, site_id TEXT REFERENCES sites(id) ON DELETE SET NULL, name TEXT NOT NULL, head INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE audit(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT);`);
  db.prepare("INSERT INTO owner VALUES(1,'alice','scrypt$salt$hash',1000)").run();
  db.prepare("INSERT INTO api_token VALUES(1,'tokenhash',2000)").run();
  db.prepare("INSERT INTO sessions VALUES('s1',9999999999999)").run(); db.prepare("INSERT INTO sessions VALUES('s2',9999999999999)").run();
  db.prepare("INSERT INTO themes VALUES('t1',NULL,'Mine',0,1,1)").run();
  for (const [i, a] of ["setup", "login", "site.created"].entries()) db.prepare("INSERT INTO audit(ts,actor,action,detail) VALUES(?,?,?,?)").run(100 + i, i === 0 ? "owner" : "api", a, null);
  db.close(); return file;
}

describe("legacy single-owner upgrade", () => {
  it("keeps the owner, API token, sessions, themes and audit history working", () => {
    const file = legacy(); const db = openDb(file);
    const users = db.prepare("SELECT username, role, status, pw_hash FROM users").all() as any[];
    expect(users).toEqual([{ username: "alice", role: "owner", status: "active", pw_hash: "scrypt$salt$hash" }]);
    const uid = (db.prepare("SELECT id FROM users").get() as any).id;
    const tokens = db.prepare("SELECT name, scope, token_hash, user_id FROM api_tokens").all() as any[];
    expect(tokens).toEqual([{ name: "Migrated token", scope: "full", token_hash: "tokenhash", user_id: uid }]);
    const sess = db.prepare("SELECT id, user_id FROM sessions").all() as any[]; expect(sess).toHaveLength(2); for (const s of sess) { expect(s.user_id).toBe(uid); expect(s.id).toMatch(/^s_/); }
    expect((db.prepare("SELECT created_by FROM themes").get() as any).created_by).toBe(uid);
    const rows = db.prepare("SELECT id,ts,actor,actor_user_id,action,detail,site_id,theme_id,outcome,prev_hash,hash FROM audit ORDER BY id").all() as any[];
    expect(rows.map((r) => r.actor)).toEqual(["owner", "api", "api"]); let prev = "";
    for (const r of rows) { expect(r.outcome).toBe("ok"); expect(r.prev_hash).toBe(prev); expect(r.hash).toBe(chainHash(prev, r)); prev = r.hash; }
  });
  it("is idempotent", () => {
    const file = legacy(); openDb(file); const db = openDb(file);
    expect((db.prepare("SELECT COUNT(*) AS n FROM users").get() as any).n).toBe(1); expect((db.prepare("SELECT COUNT(*) AS n FROM api_tokens").get() as any).n).toBe(1);
    expect((db.prepare("SELECT COUNT(DISTINCT id) AS n FROM sessions").get() as any).n).toBe(2);
  });
  it("a fresh database has the new tables and no users", () => {
    const db = openDb(":memory:"); expect((db.prepare("SELECT COUNT(*) AS n FROM users").get() as any).n).toBe(0);
    for (const t of ["passkeys", "recovery_codes", "site_members", "invites", "login_challenges", "api_tokens"]) expect(() => db.prepare(`SELECT 1 FROM ${t}`).all()).not.toThrow();
  });
});
