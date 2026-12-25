import { describe, it, expect } from "vitest";
import { boot, setupOwner, addUser, grant, PW } from "./helpers.ts";
import { TOOL_ACCESS } from "../src/tools.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);

describe("every tool is guarded", () => {
  it("has an access entry for each tool, and denies an outsider and a viewer what they may not do", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); const site = async (n: string) => (await owner.json("POST", "/api/sites", { name: n, ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id as string;
    const A = await site("A"), B = await site("B"); const th = async (s: string) => (await owner.json("POST", "/api/themes", { name: "T", siteId: s })).id as string; const tA = await th(A), tB = await th(B);
    const names = ((await (await b.client().req("GET", "/api/v1/openapi.json")).text(), Object.keys(TOOL_ACCESS)));
    const mcpTools = await owner.req("POST", "/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" }).then((r) => r.json()); const listed = mcpTools.result.tools.map((t: any) => t.name as string);
    expect(listed.filter((n: string) => !TOOL_ACCESS[n]), "add the tool to TOOL_ACCESS").toEqual([]); expect(names.length).toBeGreaterThan(10);
    const vw = await addUser(b, "vw"); grant(b, vw.id, A, "viewer"); const out = await addUser(b, "out"); grant(b, out.id, B, "editor");
    const args: Record<string, object> = { get_theme: { themeId: tA }, validate_theme: { themeId: tA }, edit_theme: { themeId: tA, commands: [{ op: "updateDesign", patch: {} }] }, undo_theme: { themeId: tA }, deploy_theme: { themeId: tA },
      run_site_audit: { siteId: A }, run_speed_test: { siteId: A }, list_missing_pages: { siteId: A }, get_site_menu: { siteId: A }, get_site_settings: { siteId: A }, get_blog_page_meta: { siteId: A }, set_blog_page_meta: { siteId: A, title: "A blog title long enough" }, update_site_settings: { siteId: A, title: "x" }, add_menu_link: { siteId: A, label: "x", url: "/x/" }, create_post: { siteId: A, title: "x", html: "<p>x</p>" }, list_ghost_images: { siteId: A }, create_theme: { name: "n", siteId: A } };
    const call = (c: any, n: string) => c.req("POST", `/api/v1/tools/${n}`, args[n]).then((r: any) => r.status);
    for (const n of Object.keys(args)) expect(await call(out.c, n), `outsider ${n}`).toBe(404);                                    // another site's editor sees nothing of site A
    const viewerAllowed = new Set(["get_theme", "validate_theme", "list_missing_pages", "get_site_menu"]);
    for (const n of Object.keys(args)) { const st = await call(vw.c, n); if (viewerAllowed.has(n)) expect([403, 404], `viewer ${n}`).not.toContain(st); else expect(st, `viewer ${n}`).toBe(403); }
  });
});

describe("image tools are for theme editors", () => {
  it("refuses a user who can only view, and lets an editor in", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); const A = (await owner.json("POST", "/api/sites", { name: "A", ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id as string;
    const vw = await addUser(b, "vw"); grant(b, vw.id, A, "viewer"); const ed = await addUser(b, "ed"); grant(b, ed.id, A, "editor");
    for (const [n, a] of [["search_photos", { q: "x" }], ["search_logos", { q: "x" }], ["list_images", {}], ["import_image", { provider: "pexels", url: "https://x.example/a.png" }]] as const) {
      expect((await vw.c.req("POST", `/api/v1/tools/${n}`, a)).status, `viewer ${n}`).toBe(403); expect((await ed.c.req("POST", `/api/v1/tools/${n}`, a)).status, `editor ${n}`).not.toBe(403);
    }
  });
});

describe("erase and delete", () => {
  it("lets only an owner erase everything, with the password and the typed word; others delete only themselves", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); const pat = await addUser(b, "pat"); await owner.req("POST", "/api/themes", { name: "T" });
    expect((await pat.c.req("POST", "/api/account/erase", { password: PW, confirm: "DELETE" })).status).toBe(403);
    expect((await owner.req("POST", "/api/account/erase", { password: "wrong password!!", confirm: "DELETE" })).status).toBe(403);
    expect((await owner.req("POST", "/api/account/erase", { password: PW, confirm: "delete" })).status).toBe(400);
    expect((await pat.c.req("POST", "/api/account/delete", { password: PW, confirm: "DELETE" })).status).toBe(200); expect((await pat.c.req("GET", "/api/themes")).status).toBe(401);
    expect((await owner.json("GET", "/api/themes")).length).toBe(1);                                  // the owner's theme survives a user deleting themselves
    expect((await owner.req("POST", "/api/account/erase", { password: PW, confirm: "DELETE" })).status).toBe(200);
    expect(await (await b.client().req("GET", "/api/auth/status")).json()).toEqual({ setupRequired: true }); expect((b.db.prepare("SELECT COUNT(*) AS n FROM themes").get() as any).n).toBe(0);
  });
});
