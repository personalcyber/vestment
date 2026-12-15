import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { boot, setupOwner, addUser, PW, type Booted } from "./helpers.ts";
import { decrypt, encrypt } from "../src/crypto.ts";
import { importBundle } from "../src/migrate.ts";

const PASS = "a long shared passphrase";
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);

/** A test install with an owner, a TOTP user with site access, a site with secrets, a theme, a picture and saved settings. */
async function source() {
  const b = boot(); const o = await setupOwner(b); const u = await addUser(b, "ed", "user");
  b.db.prepare("INSERT INTO sites(id,name,ghost_url,admin_key_enc,staff_token_enc,created) VALUES('s1','Blog','https://blog.example',?,?,1)").run(encrypt(b.kek, "id:secret", "site:s1:admin"), encrypt(b.kek, "staff-token", "site:s1:staff"));
  b.db.prepare("INSERT INTO site_members(user_id,site_id,role) VALUES(?,?,?)").run(u.id, "s1", "editor");
  b.db.prepare("UPDATE users SET totp_secret_enc=? WHERE id=?").run(encrypt(b.kek, "JBSWY3DPEHPK3PXP", `user:${u.id}:totp`), u.id);
  b.db.prepare("INSERT INTO passkeys(id,user_id,credential_id,public_key,counter,name,created) VALUES('k1',?,?,?,0,'k',1)").run(u.id, "cred", new Uint8Array([1]));
  const t = await o.c.json("POST", "/api/themes", { name: "Mine", siteId: "s1" });
  writeFileSync(join(b.dir, "assets", "pic1.png"), PNG); b.db.prepare("INSERT INTO assets(file,mime,size,created) VALUES('pic1.png','image/png',?,1)").run(PNG.length);
  b.db.prepare("INSERT INTO kv(key,value) VALUES('llm_key',?)").run(encrypt(b.kek, "sk-test", "llm")); b.db.prepare("INSERT INTO kv(key,value) VALUES('llm','{\"provider\":\"x\"}')").run();
  b.db.prepare("INSERT INTO kv(key,value) VALUES('integration_turnstileSecret',?)").run(encrypt(b.kek, "0xSECRET-captcha", "integration:turnstileSecret")); b.db.prepare("INSERT INTO kv(key,value) VALUES('captcha_default','turnstile')").run();
  b.db.prepare("INSERT INTO submissions(id,form_id,theme_id,data,created) VALUES('sub1','f1',?, '{}',1)").run(t.id);
  return { b, o, u, themeId: t.id as string };
}
const exportFile = async (s: Awaited<ReturnType<typeof source>>, groups: Record<string, boolean> = {}) => {
  const r = await s.o.c.req("POST", "/api/migrate/export", { passphrase: PASS, groups }); expect(r.status).toBe(200); return new Uint8Array(await r.arrayBuffer());
};
const upload = async (b: Booted, c: { req: Function; cookie?: () => string }, path: string, bytes: Uint8Array, pass = PASS, extra: Record<string, string> = {}) => {
  const fd = new FormData(); fd.set("file", new File([new Uint8Array(bytes)], "x.vestment-bundle")); fd.set("passphrase", pass); for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  const cookie = c.cookie?.() ?? ""; return b.app.request(path, { method: "POST", headers: cookie ? { cookie, "x-gb-csrf": "1" } : {}, body: fd });
};

describe("migration bundle", () => {
  it("moves users, secrets, sites, themes and pictures to a fresh install with a different key", async () => {
    const s = await source(); const bytes = await exportFile(s);
    expect(Buffer.from(bytes).toString("latin1")).not.toContain("blog.example"); expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe("VSTB1");
    const t = boot(); expect((await t.client().json("GET", "/api/auth/status")).setupRequired).toBe(true);
    const r = await upload(t, t.client(), "/api/auth/setup-import", bytes); expect(r.status).toBe(200);
    const out = await r.json(); expect(out.inserted.users).toBe(2); expect(out.inserted.sites).toBe(1); expect(out.inserted.themes).toBe(1);
    const site = t.db.prepare("SELECT * FROM sites WHERE id='s1'").get() as any;
    expect(decrypt(t.kek, site.admin_key_enc, "site:s1:admin")).toBe("id:secret"); expect(decrypt(t.kek, site.staff_token_enc, "site:s1:staff")).toBe("staff-token");
    const ed = t.db.prepare("SELECT * FROM users WHERE username='ed'").get() as any; expect(decrypt(t.kek, ed.totp_secret_enc, `user:${ed.id}:totp`)).toBe("JBSWY3DPEHPK3PXP");
    expect(decrypt(t.kek, (t.db.prepare("SELECT value FROM kv WHERE key='llm_key'").get() as any).value, "llm")).toBe("sk-test");
    expect(decrypt(t.kek, (t.db.prepare("SELECT value FROM kv WHERE key='integration_turnstileSecret'").get() as any).value, "integration:turnstileSecret")).toBe("0xSECRET-captcha");
    expect((t.db.prepare("SELECT value FROM kv WHERE key='captcha_default'").get() as any).value).toBe("turnstile");
    expect(t.db.prepare("SELECT role FROM site_members WHERE user_id=? AND site_id='s1'").get(ed.id)).toEqual({ role: "editor" });
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM passkeys").get()).toEqual({ n: 0 });
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM submissions").get()).toEqual({ n: 0 }); // off by default
    expect(readFileSync(join(t.dir, "assets", "pic1.png"))).toEqual(Buffer.from(PNG));
    expect((t.db.prepare("SELECT COUNT(*) AS n FROM history WHERE theme_id=?").get(s.themeId) as any).n).toBeGreaterThan(0);
    const login = t.client(); expect((await login.req("POST", "/api/auth/login", { username: "owner", password: PW })).status).toBe(200);
    expect((await login.json("GET", "/api/themes")).length).toBe(1);
    expect((t.db.prepare("SELECT action FROM audit WHERE action='migrate.import'").get() as any)?.action).toBe("migrate.import");
    expect((await upload(t, t.client(), "/api/auth/setup-import", bytes)).status).toBe(409);
  });

  it("includes form submissions only when asked", async () => {
    const s = await source(); const t = boot();
    expect((await (await upload(t, t.client(), "/api/auth/setup-import", await exportFile(s, { submissions: true }))).json()).inserted.submissions).toBe(1);
  });

  it("brings schedules across switched off, so two editors never push to one site", async () => {
    const s = await source(); s.b.db.prepare("INSERT INTO auto_deploys(theme_id,enabled,every_hours,mode,last_hash,fails,next_due) VALUES(?,?,?,?,?,?,?)").run(s.themeId, 1, 6, "current", "abc", 2, 12345);
    const t = boot(); expect((await upload(t, t.client(), "/api/auth/setup-import", await exportFile(s))).status).toBe(200);
    expect(t.db.prepare("SELECT enabled,every_hours,mode,last_hash,fails,next_due FROM auto_deploys WHERE theme_id=?").get(s.themeId)).toEqual({ enabled: 0, every_hours: 6, mode: "current", last_hash: "abc", fails: 0, next_due: null });
  });

  it("refuses a wrong passphrase, a short one, a non-bundle file, and anyone but the owner", async () => {
    const s = await source(); const bytes = await exportFile(s); const t = boot();
    const bad = await upload(t, t.client(), "/api/auth/setup-import", bytes, "not the passphrase"); expect(bad.status).toBe(400); expect((await bad.json()).error).toMatch(/Wrong passphrase/);
    expect((await upload(t, t.client(), "/api/auth/setup-import", new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50]))).status).toBe(400);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 0 });
    expect((await s.o.c.req("POST", "/api/migrate/export", { passphrase: "short" })).status).toBe(400);
    const admin = await addUser(s.b, "adm", "admin"); expect((await admin.c.req("POST", "/api/migrate/export", { passphrase: PASS })).status).toBe(403);
    expect((await s.b.client().req("POST", "/api/migrate/export", { passphrase: PASS })).status).toBe(401);
    expect((await s.b.app.request("/api/migrate/export", { method: "POST", headers: { authorization: `Bearer ${s.o.apiToken}`, "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ passphrase: PASS }) })).status).toBe(403);
  });

  it("imports into a running install without overwriting, and demotes a second owner", async () => {
    const s = await source(); const bytes = await exportFile(s); const t = boot(); const o = await setupOwner(t, "boss"); await addUser(t, "ed", "user");
    const dry = await upload(t, o.c, "/api/migrate/import", bytes, PASS, { dryRun: "1" }); const d = await dry.json(); expect(d.dryRun).toBe(true); expect(d.inserted.sites).toBe(1);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM sites").get()).toEqual({ n: 0 }); expect(existsSync(join(t.dir, "assets", "pic1.png"))).toBe(false);
    const r = await (await upload(t, o.c, "/api/migrate/import", bytes)).json();
    expect(r.skipped.users).toBe(1); expect(r.inserted.users).toBe(1); expect(r.warnings.join(" ")).toMatch(/imported as an admin/);
    expect(t.db.prepare("SELECT role FROM users WHERE username='owner'").get()).toEqual({ role: "admin" });
    expect((await (await upload(t, o.c, "/api/migrate/import", bytes)).json()).inserted.sites ?? 0).toBe(0);
    expect((await upload(t, (await addUser(t, "adm", "admin")).c, "/api/migrate/import", bytes)).status).toBe(403);
  });

  it("rejects bundle file names that could escape the assets folder", async () => {
    const s = await source(); const t = boot(); const { zipSync, strToU8 } = await import("fflate"); const { sealBundle } = await import("../src/bundle.ts");
    const evil = zipSync({ "manifest.json": strToU8(JSON.stringify({ format: 1, groups: { library: true } })), "data.json": strToU8(JSON.stringify({ assets: [{ file: "../evil.png", mime: "image/png", size: 1, created: 1 }] })), "assets/../evil.png": new Uint8Array([1]) });
    const res = await importBundle({ db: t.db, kek: t.kek, assetDir: join(t.dir, "assets") }, await sealBundle(evil, PASS), PASS);
    expect(res.inserted.assets ?? 0).toBe(0); expect(res.warnings.join(" ")).toMatch(/missing from the bundle/); expect(existsSync(join(t.dir, "evil.png"))).toBe(false); void s;
  });
});
