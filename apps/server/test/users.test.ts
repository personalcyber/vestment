import { describe, it, expect } from "vitest";
import { boot, setupOwner, addUser, PW } from "./helpers.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const tokenOf = (url: string) => url.split("invite=")[1];
const accept = (b: ReturnType<typeof boot>, url: string, body: object) => { const c = b.client(); return c.req("POST", `/api/invites/${tokenOf(url)}/accept`, body).then((r) => ({ c, r })); };

describe("user administration", () => {
  it("invites someone with site grants, once, and the invite expires", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b);
    const site = (await owner.json("POST", "/api/sites", { name: "A", ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id;
    const inv = await owner.json("POST", "/api/users/invite", { role: "user", grants: [{ siteId: site, role: "editor" }] }); expect(inv.inviteUrl).toContain("?invite=gbi_");
    expect(JSON.stringify(b.db.prepare("SELECT * FROM invites").all())).not.toContain(tokenOf(inv.inviteUrl)); // only a hash is stored
    expect((await b.client().req("GET", `/api/invites/${tokenOf(inv.inviteUrl)}`)).status).toBe(200);
    const { c, r } = await accept(b, inv.inviteUrl, { username: "Pat", password: PW }); expect(r.status).toBe(200);
    expect(await c.json("GET", "/api/auth/me")).toMatchObject({ username: "Pat", role: "user", sites: [{ siteId: site, role: "editor" }] });
    expect((await accept(b, inv.inviteUrl, { username: "Pat2", password: PW })).r.status).toBe(404); // single use
    const old = await owner.json("POST", "/api/users/invite", { role: "user" }); b.db.prepare("UPDATE invites SET expires=? WHERE used=0").run(Date.now() - 1);
    expect((await accept(b, old.inviteUrl, { username: "late", password: PW })).r.status).toBe(404);
  });
  it("keeps usernames unique, whatever the case", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); await addUser(b, "Sam");
    const inv = await owner.json("POST", "/api/users/invite", {}); expect((await accept(b, inv.inviteUrl, { username: "sam", password: PW })).r.status).toBe(409);
    expect((await accept(b, inv.inviteUrl, { username: "bad name!", password: PW })).r.status).toBe(400);
  });
  it("lets only an owner touch owners", async () => {
    const b = boot(); const { c: owner, id: ownerId } = await setupOwner(b); const adm = await addUser(b, "adm", "admin");
    expect((await adm.c.req("POST", "/api/users/invite", { role: "owner" })).status).toBe(403);
    expect((await adm.c.req("PATCH", `/api/users/${ownerId}`, { status: "disabled" })).status).toBe(403);
    expect((await adm.c.req("DELETE", `/api/users/${ownerId}`)).status).toBe(403);
    const pat = await addUser(b, "pat"); expect((await adm.c.req("PATCH", `/api/users/${pat.id}`, { role: "owner" })).status).toBe(403);
    expect((await owner.req("PATCH", `/api/users/${pat.id}`, { role: "admin" })).status).toBe(200);
  });
  it("never lets the last active owner be demoted, disabled or deleted", async () => {
    const b = boot(); const { c: owner, id } = await setupOwner(b);
    for (const body of [{ role: "admin" }, { status: "disabled" }]) { const r = await owner.req("PATCH", `/api/users/${id}`, body); expect(r.status).toBe(409); expect((await r.json()).error).toMatch(/at least one active owner/); }
    expect((await owner.req("DELETE", `/api/users/${id}`)).status).toBe(409);
    expect((await owner.req("POST", "/api/account/delete", { password: PW, confirm: "DELETE" })).status).toBe(409);
    const two = await addUser(b, "o2", "owner"); expect((await owner.req("PATCH", `/api/users/${id}`, { role: "admin" })).status).toBe(200); expect((await two.c.req("PATCH", `/api/users/${two.id}`, { status: "disabled" })).status).toBe(409);
  });
  it("ends sessions when a user is disabled or their role changes, and removes everything on delete", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); const pat = await addUser(b, "pat");
    expect((await pat.c.req("GET", "/api/themes")).status).toBe(200);
    await owner.req("PATCH", `/api/users/${pat.id}`, { role: "admin" }); expect((await pat.c.req("GET", "/api/themes")).status).toBe(401);
    const pat2 = await addUser(b, "pat2"); await owner.req("PATCH", `/api/users/${pat2.id}`, { status: "disabled" }); expect((await pat2.c.req("GET", "/api/themes")).status).toBe(401);
    const tok = b.db.prepare("INSERT INTO api_tokens(id,user_id,name,token_hash,scope,created) VALUES('t1',?,?,?,?,?)").run(pat2.id, "x", "h", "full", Date.now()); void tok;
    expect((await owner.req("DELETE", `/api/users/${pat2.id}`)).status).toBe(200);
    for (const t of ["sessions", "api_tokens", "site_members", "passkeys"]) expect((b.db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id=?`).get(pat2.id) as any).n, t).toBe(0);
    expect((b.db.prepare("SELECT COUNT(*) AS n FROM audit WHERE detail LIKE ?").get(`%${pat2.id}%`) as any).n).toBeGreaterThan(0); // history keeps the name
  });
  it("lets a site manager grant and revoke on their own site only", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b);
    const mk = async (n: string) => (await owner.json("POST", "/api/sites", { name: n, ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id;
    const A = await mk("A"), B = await mk("B"); const mg = await addUser(b, "mg"), pat = await addUser(b, "pat");
    b.db.prepare("INSERT INTO site_members VALUES(?,?,?)").run(mg.id, A, "manager");
    expect((await mg.c.req("PUT", `/api/users/${pat.id}/sites/${A}`, { role: "viewer" })).status).toBe(200);
    expect((await mg.c.req("PUT", `/api/users/${pat.id}/sites/${B}`, { role: "viewer" })).status).toBe(404);
    expect((await mg.c.json("GET", `/api/sites/${A}/members`)).map((m: any) => m.username)).toEqual(["mg", "pat"].sort());
    expect((await mg.c.req("DELETE", `/api/users/${pat.id}/sites/${A}`)).status).toBe(200);
    expect((await mg.c.req("GET", "/api/users")).status).toBe(403);
  });
  it("resets a user's sign-in with a one-time link that clears every other way in", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); const pat = await addUser(b, "pat");
    b.db.prepare("UPDATE users SET totp_secret_enc='v1.x.y.z' WHERE id=?").run(pat.id);
    const inv = await owner.json("POST", `/api/users/${pat.id}/reset`); expect((await pat.c.req("GET", "/api/themes")).status).toBe(401);
    expect((await b.client().req("POST", "/api/auth/login", { username: "pat", password: PW })).status).toBe(401);
    const { r } = await accept(b, inv.inviteUrl, { password: "a different long password" }); expect(r.status).toBe(200);
    expect(b.db.prepare("SELECT totp_secret_enc FROM users WHERE id=?").get(pat.id)).toEqual({ totp_secret_enc: null });
    expect((await b.client().req("POST", "/api/auth/login", { username: "pat", password: "a different long password" })).status).toBe(200);
  });
  it("asks for a recent sign-in before sensitive changes", async () => {
    let t = Date.now(); const b = boot({ clock: () => t }); const { c: owner } = await setupOwner(b); const pat = await addUser(b, "pat");
    t += 6 * 60_000; const r = await owner.req("DELETE", `/api/users/${pat.id}`); expect(r.status).toBe(403); expect((await r.json()).code).toBe("reauth_required");
    expect((await owner.req("POST", "/api/auth/reauth", { password: "wrong password!!" })).status).toBe(403);
    expect((await owner.req("POST", "/api/auth/reauth", { password: PW })).status).toBe(200);
    expect((await owner.req("DELETE", `/api/users/${pat.id}`)).status).toBe(200);
  });
});
