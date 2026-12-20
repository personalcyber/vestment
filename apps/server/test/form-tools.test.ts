import { describe, it, expect } from "vitest";
import { boot, setupOwner, addUser, grant } from "./helpers.ts";
import { bindForm, isToolImage, type Tool } from "../src/tools.ts";
import { handleMcpBody } from "../src/mcp.ts";
import { z } from "zod";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const GOOD = { name: "Ada", email: "ada@example.com", message: "Hello there" };

async function world() {
  const b = boot({ trustProxy: true }); const { c: owner } = await setupOwner(b);
  const A = (await owner.json("POST", "/api/sites", { name: "A", ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id as string;
  const B = (await owner.json("POST", "/api/sites", { name: "B", ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id as string;
  const theme = await owner.json("POST", "/api/themes", { name: "Forms", siteId: A });
  const add = async (themeId: string, type = "contact") => (await owner.json("POST", `/api/themes/${themeId}/commands`, { commands: [{ op: "addSection", page: "home", type, settings: {} }] })).theme.pages.home.at(-1);
  const sec = await add(theme.id); const formId = sec.settings.formId as string;
  const tool = (c: typeof owner, n: string, a: unknown = {}) => c.req("POST", `/api/v1/tools/${n}`, a);
  // one clean entry (slow enough, with a token) and one flagged as spam (no token)
  let ip = 0; const post = (body: unknown) => b.app.request(`/f/${formId}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", "x-forwarded-for": `10.9.0.${++ip}` }, body: JSON.stringify(body) });
  const tk = (await (await b.app.request(`/f/${formId}/t`, { headers: { "x-forwarded-for": "8.8.8.8" } })).json()).t as string;
  const real = Date.now; Date.now = () => real() + 5000; try { expect((await post({ ...GOOD, _t: tk })).status).toBe(200); } finally { Date.now = real; }
  expect((await post({ ...GOOD, email: "bot@example.com" })).status).toBe(200);
  return { b, owner, A, B, theme, formId, tool, add };
}

describe("form tools", () => {
  it("lists forms and entries, and moves entries between inbox and spam folder", async () => {
    const w = await world();
    const forms = (await (await w.tool(w.owner, "list_forms", { themeId: w.theme.id })).json()).result;
    expect(forms).toMatchObject([{ formId: w.formId, type: "contact", count: 1, spam: 1 }]);
    const inbox = (await (await w.tool(w.owner, "list_form_entries", { formId: w.formId })).json()).result;
    expect(inbox.total).toBe(1); expect(inbox.spam).toBe(1); expect(inbox.items[0].data.email).toBe("ada@example.com");
    const spam = (await (await w.tool(w.owner, "list_form_entries", { formId: w.formId, status: "spam" })).json()).result;
    expect(spam.items).toHaveLength(1); expect(spam.items[0].reason).toBe("no_token");
    // not spam -> inbox, then back to spam
    expect((await w.tool(w.owner, "mark_entry_not_spam", { formId: w.formId, entryId: spam.items[0].id })).status).toBe(200);
    expect((await (await w.tool(w.owner, "list_form_entries", { formId: w.formId })).json()).result.total).toBe(2);
    expect((await w.tool(w.owner, "mark_entry_spam", { formId: w.formId, entryId: spam.items[0].id })).status).toBe(200);
    expect((await (await w.tool(w.owner, "list_form_entries", { formId: w.formId, status: "spam" })).json()).result.total).toBe(1);
    expect((await w.tool(w.owner, "mark_entry_spam", { formId: w.formId, entryId: "nope" })).status).toBe(404);
    // clear spam removes only the spam, delete removes one entry; both are in the audit log
    expect((await (await w.tool(w.owner, "clear_form_spam", { formId: w.formId })).json()).result).toEqual({ removed: 1 });
    const left = (await (await w.tool(w.owner, "list_form_entries", { formId: w.formId })).json()).result;
    expect(left.total).toBe(1); expect(left.spam).toBe(0);
    expect((await w.tool(w.owner, "delete_form_entry", { formId: w.formId, entryId: left.items[0].id })).status).toBe(200);
    expect((await (await w.tool(w.owner, "list_form_entries", { formId: w.formId })).json()).result.total).toBe(0);
    const log = (w.b.db.prepare("SELECT action FROM audit").all() as { action: string }[]).map((r) => r.action);
    expect(log).toEqual(expect.arrayContaining(["form.entry.notspam", "form.entry.spam", "form.spam.cleared", "form.entry.deleted"]));
  });

  it("checks the caller's role on the form's site", async () => {
    const w = await world();
    const vw = await addUser(w.b, "vw"); grant(w.b, vw.id, w.A, "viewer"); const ed = await addUser(w.b, "ed"); grant(w.b, ed.id, w.A, "editor"); const out = await addUser(w.b, "out"); grant(w.b, out.id, w.B, "editor");
    const f = { formId: w.formId, entryId: "x" };
    for (const [n, a] of [["list_form_entries", { formId: w.formId }], ["mark_entry_spam", f], ["delete_form_entry", f], ["clear_form_spam", { formId: w.formId }]] as const) {
      expect((await w.tool(out.c, n, a)).status, `outsider ${n}`).toBe(404);
      expect((await w.tool(vw.c, n, a)).status, `viewer ${n}`).toBe(403);
    }
    expect((await w.tool(vw.c, "list_forms", { themeId: w.theme.id })).status).toBe(403); expect((await w.tool(out.c, "list_forms", { themeId: w.theme.id })).status).toBe(404);
    expect((await w.tool(ed.c, "list_form_entries", { formId: w.formId })).status).toBe(200); expect((await w.tool(ed.c, "mark_entry_spam", { formId: w.formId, entryId: "nope" })).status).toBe(404);
    expect((await w.tool(ed.c, "list_form_entries", { formId: "f_" + "0".repeat(20) })).status).toBe(404); // unknown form: admins only
    expect((await w.tool(ed.c, "get_integrations_status")).status).toBe(403); expect((await w.tool(ed.c, "get_donations_status", { siteId: w.A })).status).toBe(403); // site manager only
  });

  it("keeps the in-app assistant to forms of its own theme", () => {
    const calls: string[] = []; const tool: Tool = { name: "list_form_entries", description: "", schema: z.object({ formId: z.string() }), readOnly: true, destructive: false, run: (a) => { calls.push(a.formId); return "ok"; } };
    const bound = bindForm(tool, "T1", (t, f) => t === "T1" && f === "f_mine");
    expect(() => bound.run({ formId: "f_other" }, "x")).toThrow(/not in this theme/); expect(bound.run({ formId: "f_mine" }, "x")).toBe("ok"); expect(calls).toEqual(["f_mine"]);
  });
});

describe("integrations, versions, wardrobe", () => {
  it("reports which keys are set and never a value", async () => {
    const w = await world();
    expect((await (await w.tool(w.owner, "get_integrations_status")).json()).result).toMatchObject({ unsplash: false, captchaDefault: "off" });
    await w.owner.req("PUT", "/api/integrations", { unsplash: "unsplash-key-123", captchaDefault: "selfhosted" });
    const r = await (await w.tool(w.owner, "get_integrations_status")).text(); expect(JSON.parse(r).result).toMatchObject({ unsplash: true, captchaDefault: "selfhosted" }); expect(r).not.toContain("unsplash-key-123");
  });

  it("lists and restores theme versions as one undoable step", async () => {
    const w = await world(); const id = w.theme.id as string;
    const saved = await (await w.owner.req("POST", `/api/themes/${id}/versions`, { label: "before" })).json();
    await w.owner.req("POST", `/api/themes/${id}/commands`, { commands: [{ op: "rename", name: "Changed" }] });
    const list = (await (await w.tool(w.owner, "list_theme_versions", { themeId: id })).json()).result; expect(list.map((v: any) => v.id)).toContain(saved.id);
    expect((await w.tool(w.owner, "restore_theme_version", { themeId: id, versionId: saved.id })).status).toBe(200);
    expect((await w.owner.json("GET", `/api/themes/${id}`)).theme.name).toBe("Forms");
    await w.tool(w.owner, "undo_theme", { themeId: id }); expect((await w.owner.json("GET", `/api/themes/${id}`)).theme.name).toBe("Changed");
    expect((await w.tool(w.owner, "restore_theme_version", { themeId: id, versionId: "nope" })).status).toBe(404);
  });

  it("saves a section to the Wardrobe and adds it to another theme with a fresh form id", async () => {
    const w = await world(); const other = await w.owner.json("POST", "/api/themes", { name: "Other" });
    const sec = (await w.owner.json("GET", `/api/themes/${w.theme.id}`)).theme.pages.home.at(-1);
    const saved = (await (await w.tool(w.owner, "save_my_section", { name: "Contact box", themeId: w.theme.id, sectionId: sec.id })).json()).result;
    expect(saved).toMatchObject({ name: "Contact box", type: "contact" });
    expect((await (await w.tool(w.owner, "list_my_sections")).json()).result.map((m: any) => m.id)).toContain(saved.id);
    expect((await w.tool(w.owner, "save_my_section", { name: "x", themeId: w.theme.id, sectionId: "nope" })).status).toBe(404);
    expect((await w.tool(w.owner, "add_my_section_to_theme", { themeId: other.id, mySectionId: saved.id, page: "home" })).status).toBe(200);
    const added = (await w.owner.json("GET", `/api/themes/${other.id}`)).theme.pages.home.at(-1); expect(added.type).toBe("contact"); expect(added.settings.formId).not.toBe(w.formId);
    const vw = await addUser(w.b, "vw"); grant(w.b, vw.id, w.A, "viewer");
    expect((await w.tool(vw.c, "save_my_section", { name: "x", themeId: w.theme.id, sectionId: sec.id })).status).toBe(403);
  });
});

describe("picture results", () => {
  it("come back to MCP clients as an image block and to REST callers as base64", async () => {
    const png = Buffer.from("fakepng").toString("base64");
    const shot: Tool = { name: "shot", description: "", schema: z.object({}), readOnly: true, destructive: false, run: () => ({ __image: { mimeType: "image/png", data: png }, note: "Screenshot of home" }) };
    expect(isToolImage(shot.run({}, "x"))).toBe(true);
    const r = await handleMcpBody({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "shot", arguments: {} } }, [shot], "x", () => {});
    expect((r.json as any).result.content).toEqual([{ type: "image", data: png, mimeType: "image/png" }, { type: "text", text: "Screenshot of home" }]);
    const w = await world(); const rest = await w.tool(w.owner, "get_theme_screenshot", { themeId: w.theme.id });
    expect([200, 400, 404, 501, 502, 503]).toContain(rest.status); // 200 where Chromium exists, a clear refusal where it does not
    if (rest.status === 200) expect((await rest.json()).result).toMatchObject({ mimeType: "image/png" });
  });
});
