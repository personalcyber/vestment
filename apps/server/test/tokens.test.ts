import { describe, it, expect } from "vitest";
import { boot, setupOwner, addUser, grant } from "./helpers.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
async function world() {
  let t = Date.now(); const b = boot({ clock: () => t }); const { c: owner, apiToken } = await setupOwner(b);
  const site = async (n: string) => (await owner.json("POST", "/api/sites", { name: n, ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id as string;
  const A = await site("A"), B = await site("B");
  const theme = async (s: string) => (await owner.json("POST", "/api/themes", { name: "T", siteId: s })).id as string;
  const tA = await theme(A), tB = await theme(B); const ed = await addUser(b, "ed"); grant(b, ed.id, A, "editor");
  const mk = async (c: any, body: object) => (await c.json("POST", "/api/tokens", body)).token as string;
  return { b, owner, apiToken, A, B, tA, tB, ed, mk, tick: (ms: number) => { t += ms; } };
}
const tool = (b: any, token: string, name: string, args: object = {}) => b.client().req("POST", `/api/v1/tools/${name}`, args, { authorization: `Bearer ${token}` });
const mcp = async (b: any, token: string, method: string, params?: object) => (await b.client().req("POST", "/mcp", { jsonrpc: "2.0", id: 1, method, params }, { authorization: `Bearer ${token}` })).json();

describe("API tokens", () => {
  it("keeps the token created at first run working as the owner", async () => {
    const w = await world(); const r = await w.b.client().req("GET", "/api/auth/me", undefined, { authorization: `Bearer ${w.apiToken}` });
    expect(await r.json()).toMatchObject({ username: "owner", role: "owner", method: "token" });
  });
  it("limits a read-scope token to reading, and a token to its user's sites", async () => {
    const w = await world(); const read = await w.mk(w.ed.c, { name: "ci", scope: "read" }); const full = await w.mk(w.ed.c, { name: "bot", scope: "full" });
    expect((await tool(w.b, read, "get_theme", { themeId: w.tA })).status).toBe(200);
    expect((await tool(w.b, read, "edit_theme", { themeId: w.tA, commands: [{ op: "updateDesign", patch: {} }] })).status).toBe(403);
    expect((await tool(w.b, full, "edit_theme", { themeId: w.tA, commands: [{ op: "updateDesign", patch: {} }] })).status).toBe(200);
    expect((await tool(w.b, full, "deploy_theme", { themeId: w.tA })).status).toBe(403);               // editors cannot deploy
    for (const name of ["get_theme", "validate_theme"]) expect((await tool(w.b, full, name, { themeId: w.tB })).status, name).toBe(404);
    expect((await tool(w.b, full, "edit_theme", { themeId: w.tB, commands: [{ op: "updateDesign", patch: {} }] })).status).toBe(404);
    expect((await tool(w.b, full, "get_site_menu", { siteId: w.B })).status).toBe(404);
    expect((await tool(w.b, full, "create_theme", { name: "x", siteId: w.B })).status).toBe(404);
  });
  it("applies the same limits over MCP and lists only what the user may see", async () => {
    const w = await world(); const tok = await w.mk(w.ed.c, { name: "mcp" });
    const denied = await mcp(w.b, tok, "tools/call", { name: "get_theme", arguments: { themeId: w.tB } }); expect(denied.result.isError).toBe(true);
    const ok = await mcp(w.b, tok, "tools/call", { name: "get_theme", arguments: { themeId: w.tA } }); expect(ok.result.isError).toBeUndefined();
    const sites = JSON.parse((await mcp(w.b, tok, "tools/call", { name: "list_sites", arguments: {} })).result.content[0].text); expect(sites.map((s: any) => s.name)).toEqual(["A"]);
    const themes = JSON.parse((await mcp(w.b, tok, "tools/call", { name: "list_themes", arguments: {} })).result.content[0].text); expect(themes.map((x: any) => x.id)).toEqual([w.tA]);
    expect((await mcp(w.b, tok, "tools/list")).result.tools.length).toBeGreaterThan(10);
    const viaRest = await (await tool(w.b, tok, "list_sites")).json(); expect(viaRest.result.map((s: any) => s.name)).toEqual(["A"]);
  });
  it("rejects expired, revoked and orphaned tokens, and records last use", async () => {
    const w = await world(); const t1 = await w.mk(w.ed.c, { name: "short", expiresDays: 1 }); const t2 = await w.mk(w.ed.c, { name: "gone" }); const t3 = await w.mk(w.ed.c, { name: "orphan" });
    expect((await tool(w.b, t1, "list_sites")).status).toBe(200); expect((w.b.db.prepare("SELECT last_used FROM api_tokens WHERE name='short'").get() as any).last_used).toBeTruthy();
    const id = (w.b.db.prepare("SELECT id FROM api_tokens WHERE name='gone'").get() as any).id; expect((await w.ed.c.req("DELETE", `/api/tokens/${id}`)).status).toBe(200); const rv = await tool(w.b, t2, "list_sites"); expect(rv.status).toBe(401); expect(await rv.json()).toEqual({ error: "API token has been revoked" });
    expect(await (await tool(w.b, "gbt_" + "0".repeat(40), "list_sites")).json()).toEqual({ error: "Invalid API token" }); // unknown value: generic
    w.b.db.prepare("UPDATE users SET status='disabled' WHERE id=?").run(w.ed.id); const off = await tool(w.b, t3, "list_sites"); expect(off.status).toBe(401); expect(await off.json()).toEqual({ error: "The account that owns this API token is not active" });
    w.b.db.prepare("UPDATE users SET status='active' WHERE id=?").run(w.ed.id); expect((await tool(w.b, t3, "list_sites")).status).toBe(200);
    w.tick(2 * 86_400_000); const r = await tool(w.b, t1, "list_sites"); expect(r.status).toBe(401); expect(await r.json()).toEqual({ error: "API token has expired" });
  });
  it("shows a token once, stores only a hash, and audits by name", async () => {
    const w = await world(); const tok = await w.mk(w.ed.c, { name: "my laptop" });
    const dump = JSON.stringify([w.b.db.prepare("SELECT * FROM api_tokens").all(), w.b.db.prepare("SELECT * FROM audit").all(), await w.ed.c.json("GET", "/api/tokens")]); expect(dump).not.toContain(tok);
    expect((w.b.db.prepare("SELECT detail FROM audit WHERE action='token.created'").get() as any).detail).toContain("my laptop");
    expect((await w.ed.c.json("GET", "/api/tokens")).map((x: any) => x.name)).toEqual(["my laptop"]);
    expect((await w.b.client().req("POST", "/api/tokens", { name: "x" }, { authorization: `Bearer ${tok}` })).status).toBe(403); // a token cannot mint tokens
  });
  it("lets users manage only their own tokens, admins anyone's", async () => {
    const w = await world(); await w.mk(w.ed.c, { name: "ed-token" }); const other = await addUser(w.b, "other");
    expect((await other.c.json("GET", "/api/tokens")).length).toBe(0); expect((await other.c.req("GET", `/api/tokens?user=${w.ed.id}`)).status).toBe(404);
    const id = (w.b.db.prepare("SELECT id FROM api_tokens WHERE name='ed-token'").get() as any).id; expect((await other.c.req("DELETE", `/api/tokens/${id}`)).status).toBe(404);
    expect((await w.owner.json("GET", `/api/tokens?user=${w.ed.id}`)).length).toBe(1); expect((await w.owner.req("DELETE", `/api/tokens/${id}`)).status).toBe(200);
  });
  it("keeps /api/token/rotate working for existing clients", async () => {
    const w = await world(); const h = { authorization: `Bearer ${w.apiToken}` }; const c = w.b.client();
    const rot = await (await c.req("POST", "/api/token/rotate", {}, h)).json(); expect((await c.req("GET", "/api/themes", undefined, h)).status).toBe(401);
    expect((await c.req("GET", "/api/themes", undefined, { authorization: `Bearer ${rot.apiToken}` })).status).toBe(200);
  });
});
