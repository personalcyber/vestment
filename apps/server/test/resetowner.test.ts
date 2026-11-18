import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boot, setupOwner, addUser, PW } from "./helpers.ts";
import { resetOwner } from "../src/users.ts";
import { openDb } from "../src/db.ts";
import { hashPassword } from "../src/crypto.ts";
import { sha256 } from "../src/crypto.ts";

describe("--reset-owner", () => {
  it("clears every way in, signs the owner out, and returns a one-time link that sets a new password", async () => {
    const b = boot(); const { c, id } = await setupOwner(b);
    b.db.prepare("UPDATE users SET totp_secret_enc='v1.x.y.z' WHERE id=?").run(id); b.db.prepare("INSERT INTO recovery_codes VALUES(?,?,0)").run(id, "h");
    b.db.prepare("INSERT INTO passkeys(id,user_id,credential_id,public_key,counter,name,created) VALUES('k1',?,?,?,0,'k',1)").run(id, "cred", new Uint8Array([1]));
    const link = resetOwner(b.db, "owner", "http://editor.example"); expect(link).toMatch(/^http:\/\/editor\.example\/\?invite=gbi_/);
    expect((await c.req("GET", "/api/themes")).status).toBe(401);
    for (const t of ["passkeys", "recovery_codes", "sessions"]) expect((b.db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id=?`).get(id) as any).n, t).toBe(0);
    expect(b.db.prepare("SELECT pw_hash, totp_secret_enc FROM users WHERE id=?").get(id)).toEqual({ pw_hash: null, totp_secret_enc: null });
    expect(JSON.stringify(b.db.prepare("SELECT * FROM invites").all())).not.toContain(link.split("invite=")[1]);
    expect((b.db.prepare("SELECT actor FROM audit WHERE action='auth.reset.cli'").get() as any).actor).toBe("cli");
    const fresh = b.client(); expect((await fresh.req("POST", `/api/invites/${link.split("invite=")[1]}/accept`, { password: "a brand new long password" })).status).toBe(200);
    expect((await b.client().req("POST", "/api/auth/login", { username: "owner", password: "a brand new long password" })).status).toBe(200);
    expect((await b.client().req("POST", "/api/auth/login", { username: "owner", password: PW })).status).toBe(401);
  });
  it("refuses an unknown name or a user who is not an owner, and changes nothing", async () => {
    const b = boot(); await setupOwner(b); const pat = await addUser(b, "pat");
    expect(() => resetOwner(b.db, "nobody", "http://x")).toThrow(/no owner called/); expect(() => resetOwner(b.db, "pat", "http://x")).toThrow(/no owner called/);
    expect((await pat.c.req("GET", "/api/themes")).status).toBe(200); expect((b.db.prepare("SELECT COUNT(*) AS n FROM invites").get() as any).n).toBe(0);
  });
  it("works from the command line and exits non-zero for a bad name", async () => {
    const dir = mkdtempSync(join(tmpdir(), "gb-cli-")); const env = { ...process.env, GHOSTBUILDER_DATA: dir, GHOSTBUILDER_PUBLIC_URL: "http://cli.example" };
    const db = openDb(join(dir, "ghostbuilder.db")); db.prepare("INSERT INTO users(id,username,display_name,role,pw_hash,status,created) VALUES('u1','alice','alice','owner',?,'active',1)").run(await hashPassword("x".repeat(12))); db.close();
    const ok = spawnSync("npx", ["tsx", "apps/server/src/main.ts", "--reset-owner", "alice"], { env, cwd: process.cwd(), encoding: "utf8" }); expect(ok.status).toBe(0); expect(ok.stdout).toMatch(/http:\/\/cli\.example\/\?invite=gbi_/);
    const bad = spawnSync("npx", ["tsx", "apps/server/src/main.ts", "--reset-owner", "nobody"], { env, cwd: process.cwd(), encoding: "utf8" }); expect(bad.status).toBe(1); expect(bad.stderr).toMatch(/no owner called/);
    void sha256;
  }, 60_000);
});
