import { describe, it, expect } from "vitest";
import { boot, setupOwner, addUser, grant, sha256, type Booted } from "./helpers.ts";
import { newId } from "../src/users.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);

/** Owner + site A + site B, a theme (with a form) on each, and users ed (editor on A), vw (viewer on A), mg (manager on A). */
async function world() {
  const b = boot(); const { c: owner } = await setupOwner(b);
  const site = async (name: string) => (await owner.json("POST", "/api/sites", { name, ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id as string;
  const A = await site("A"), B = await site("B");
  const theme = async (siteId: string) => { const t = await owner.json("POST", "/api/themes", { name: "T", siteId }); const r = await owner.json("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "form" }] }); expect(r.error).toBeUndefined(); const f = (await owner.json("GET", `/api/themes/${t.id}/forms`))[0].formId as string; return { id: t.id as string, form: f }; };
  const tA = await theme(A), tB = await theme(B);
  const ed = await addUser(b, "ed"), vw = await addUser(b, "vw"), mg = await addUser(b, "mg");
  grant(b, ed.id, A, "editor"); grant(b, vw.id, A, "viewer"); grant(b, mg.id, A, "manager");
  const auditB = newId("a"); b.db.prepare("INSERT INTO audits(id,site_id,status,done,total,created,report) VALUES(?,?,?,?,?,?,?)").run(auditB, B, "done", 1, 1, Date.now(), "{}");
  return { b, owner, A, B, tA, tB, ed, vw, mg, auditB };
}
const status = async (c: any, method: string, path: string, body?: unknown) => (await c.req(method, path, body)).status;

describe("site access", () => {
  it("lists only the sites and themes a user may see", async () => {
    const w = await world();
    expect((await w.ed.c.json("GET", "/api/sites")).map((s: any) => s.name)).toEqual(["A"]);
    expect((await w.ed.c.json("GET", "/api/themes")).map((t: any) => t.id)).toEqual([w.tA.id]);
    expect((await w.owner.json("GET", "/api/sites")).length).toBe(2);
  });
  it("answers 404, not 403, for anything on a site the user has no grant on", async () => {
    const w = await world(); const e = w.ed.c;
    for (const path of [`/api/themes/${w.tB.id}`, `/api/themes/${w.tB.id}/preview/home`, `/api/themes/${w.tB.id}/export.zip`, `/api/themes/${w.tB.id}/forms`, `/api/forms/${w.tB.form}/submissions`, `/api/forms/${w.tB.form}/export.csv`, `/api/audits/${w.auditB}`, `/api/sites/${w.B}/preview-data`, `/api/sites/${w.B}/missing`])
      expect(await status(e, "GET", path), path).toBe(404);
    expect(await status(e, "POST", `/api/themes/${w.tB.id}/commands`, { commands: [{ op: "updateDesign", patch: {} }] })).toBe(404);
    expect(await status(e, "POST", `/api/themes/${w.tB.id}/deploy`, {})).toBe(404);
    expect(await status(e, "DELETE", `/api/themes/${w.tB.id}`)).toBe(404);
    expect(await status(e, "GET", `/api/v1/missing-pages?siteId=${w.B}`)).toBe(404);
    expect(await status(e, "POST", "/api/themes", { name: "x", siteId: w.B })).toBe(404);
  });
  it("viewers read; editors edit; only managers deploy and change a site", async () => {
    const w = await world();
    expect(await status(w.vw.c, "GET", `/api/themes/${w.tA.id}`)).toBe(200);
    expect(await status(w.vw.c, "POST", `/api/themes/${w.tA.id}/commands`, { commands: [{ op: "updateDesign", patch: {} }] })).toBe(403);
    expect(await status(w.vw.c, "GET", `/api/forms/${w.tA.form}/submissions`)).toBe(403);
    expect(await status(w.ed.c, "GET", `/api/forms/${w.tA.form}/submissions`)).toBe(200);
    expect(await status(w.ed.c, "POST", `/api/themes/${w.tA.id}/commands`, { commands: [{ op: "updateDesign", patch: {} }] })).toBe(200);
    expect(await status(w.ed.c, "POST", `/api/themes/${w.tA.id}/deploy`, {})).toBe(403);
    expect(await status(w.ed.c, "GET", `/api/themes/${w.tA.id}/auto-deploy`)).toBe(403);
    expect(await status(w.ed.c, "PUT", `/api/themes/${w.tA.id}/auto-deploy`, { enabled: true })).toBe(403);
    expect(await status(w.ed.c, "POST", `/api/themes/${w.tA.id}/auto-deploy/run`, {})).toBe(403);
    expect(await status(w.mg.c, "PUT", `/api/themes/${w.tA.id}/auto-deploy`, { enabled: true })).toBe(200);
    expect(await status(w.ed.c, "PATCH", `/api/sites/${w.A}`, { name: "x" })).toBe(403);
    expect(await status(w.ed.c, "PUT", "/api/ai/config", { provider: "ollama", baseUrl: "http://x/v1", model: "m" })).toBe(403);
    expect(await status(w.ed.c, "POST", "/api/ai/test", {})).toBe(403);
    expect(await status(w.ed.c, "POST", "/api/ai/models", {})).toBe(403);
    expect(await status(w.ed.c, "GET", `/api/sites/${w.A}/ghost-settings`)).toBe(403);
    expect([403, 404]).not.toContain(await status(w.mg.c, "POST", `/api/themes/${w.tA.id}/deploy`, { confirmReplace: true }));
    expect(await status(w.mg.c, "PATCH", `/api/sites/${w.A}`, { name: "A2" })).toBe(200);
    expect(await status(w.mg.c, "POST", "/api/sites", { name: "n", ghostUrl: "http://127.0.0.1:2", adminKey: KEY })).toBe(403); // only owners/admins add sites
  });
  it("keeps unlinked themes with their creator", async () => {
    const w = await world(); const t = await w.ed.c.json("POST", "/api/themes", { name: "Draft" });
    expect(await status(w.ed.c, "GET", `/api/themes/${t.id}`)).toBe(200); expect(await status(w.owner, "GET", `/api/themes/${t.id}`)).toBe(200);
    expect(await status(w.vw.c, "GET", `/api/themes/${t.id}`)).toBe(404); expect(await status(w.mg.c, "GET", `/api/themes/${t.id}`)).toBe(404);
    expect(await status(w.vw.c, "POST", "/api/themes", { name: "nope" })).toBe(403);
  });
  it("limits what a read-scope API token may do", async () => {
    const w = await world(); const tok = "gbt_readonly"; w.b.db.prepare("INSERT INTO api_tokens(id,user_id,name,token_hash,scope,created) VALUES(?,?,?,?,?,?)").run(newId("t"), w.ed.id, "r", sha256(tok), "read", Date.now());
    const h = { authorization: `Bearer ${tok}` }; const c = w.b.client();
    expect((await c.req("GET", `/api/themes/${w.tA.id}`, undefined, h)).status).toBe(200);
    expect((await c.req("POST", `/api/themes/${w.tA.id}/commands`, { commands: [{ op: "updateDesign", patch: {} }] }, h)).status).toBe(403);
    expect((await c.req("GET", `/api/themes/${w.tB.id}`, undefined, h)).status).toBe(404);
  });
  it("keeps the public endpoints public and instance settings admin-only", async () => {
    const w = await world(); const anon = w.b.client();
    expect((await anon.req("GET", "/api/health")).status).toBe(200); expect((await anon.req("GET", `/f/${w.tA.form}/count`)).status).toBe(200); expect((await anon.req("POST", `/f/${w.tA.form}`, {})).status).not.toBe(401);
    expect(await status(w.ed.c, "GET", "/api/integrations")).toBe(403); expect(await status(w.owner, "GET", "/api/integrations")).toBe(200);
    expect(await status(w.ed.c, "GET", "/api/audit")).toBe(403);
  });
  it("hides where a picture is used on sites the user cannot see", async () => {
    const w = await world(); const file = "ab".repeat(16) + ".png";
    w.b.db.prepare("INSERT INTO assets(file,mime,size,created,alt,credit,source,width,height) VALUES(?,?,?,?,?,?,?,?,?)").run(file, "image/png", 10, Date.now(), "", "", "upload", 8, 8);
    for (const t of [w.tA, w.tB]) expect((await w.owner.json("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "image", settings: { image: `asset:${file}` } }] })).error).toBeUndefined();
    const usage = (c: any) => c.json("GET", "/api/images").then((r: any[]) => r.find((x) => x.file === file).usage.map((u: any) => u.themeId));
    expect((await usage(w.owner)).sort()).toEqual([w.tA.id, w.tB.id].sort()); expect(await usage(w.ed.c)).toEqual([w.tA.id]);
  });
});

describe("linking a theme to a different site", () => {
  it("the owner can move a theme; the move needs edit rights on the site it goes to", async () => {
    const w = await world();
    // an editor on A cannot pull a theme into a site they have no access to
    expect(await status(w.ed.c, "PATCH", `/api/themes/${w.tA.id}`, { siteId: w.B })).toBe(404);
    // an editor cannot move a theme that is on a site they cannot see either
    expect(await status(w.ed.c, "PATCH", `/api/themes/${w.tB.id}`, { siteId: w.A })).toBe(404);
    // the owner moves B's theme to A: both themes are now linked to A, and it is the most recently touched
    const r = await w.owner.json("PATCH", `/api/themes/${w.tB.id}`, { siteId: w.A });
    expect(r.siteId).toBe(w.A);
    const list = await w.owner.json("GET", "/api/themes");
    expect(list.filter((t: any) => t.siteId === w.A).map((t: any) => t.id).sort()).toEqual([w.tA.id, w.tB.id].sort());
    expect(Math.max(...list.filter((t: any) => t.siteId === w.A).map((t: any) => t.updated))).toBe(list.find((t: any) => t.id === w.tB.id).updated);
  });
});
