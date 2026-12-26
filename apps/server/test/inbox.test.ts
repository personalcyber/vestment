import { describe, it, expect } from "vitest";
import { boot, setupOwner, addUser, grant } from "./helpers.ts";

const tick = () => new Promise((r) => setTimeout(r, 5));
const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);

/** One site with a theme and a contact form on it, and a way to drop entries straight into the table. */
async function setup() {
  const b = boot(); const o = await setupOwner(b);
  const site = await o.c.json("POST", "/api/sites", { name: "Blog", ghostUrl: "http://127.0.0.1:1", adminKey: KEY });
  const theme = await o.c.json("POST", "/api/themes", { name: "T", siteId: site.id });
  const r = await o.c.json("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "form", settings: { title: "Contact" } }] });
  const formId = r.theme.pages.home.at(-1).settings.formId as string;
  let n = 0;
  const submit = (data: Record<string, unknown>, o2: { created?: number; status?: string; member?: string | null } = {}) =>
    b.db.prepare("INSERT INTO submissions(id,form_id,theme_id,data,created,status,member_status) VALUES(?,?,?,?,?,?,?)").run(`s${++n}`, formId, theme.id, JSON.stringify(data), o2.created ?? Date.now(), o2.status ?? "ok", o2.member ?? null);
  return { b, o, site, formId, submit };
}

describe("dashboard inbox", () => {
  it("counts only entries newer than the first look, previews the latest, and ignores spam and unconfirmed signups", async () => {
    const s = await setup();
    s.submit({ name: "Old", email: "old@example.com", message: "before the feature" }, { created: Date.now() - 5000 });
    const first = await s.o.c.json("GET", "/api/inbox"); expect(first.newTotal).toBe(0); expect(first.forms).toHaveLength(1); expect(first.forms[0]).toMatchObject({ formId: s.formId, title: "Contact", newCount: 0, total: 1 });
    await tick(); s.submit({ name: "Jane", email: "jane@example.com", message: "Hello there" }); s.submit({ name: "Spammer", message: "buy" }, { status: "spam" }); s.submit({ name: "Pending", email: "p@example.com" }, { member: "unconfirmed" });
    const next = await s.o.c.json("GET", "/api/inbox"); expect(next.newTotal).toBe(1); expect(next.forms[0].newCount).toBe(1); expect(next.forms[0].latest.preview).toContain("Jane");
  });

  it("marks a form or everything as read", async () => {
    const s = await setup(); await s.o.c.json("GET", "/api/inbox"); await tick();
    s.submit({ name: "A", message: "one" }); s.submit({ name: "B", message: "two" });
    expect((await s.o.c.json("GET", "/api/inbox")).newTotal).toBe(2);
    expect((await s.o.c.req("POST", "/api/inbox/read", { formId: "f_" + "0".repeat(20) })).status).toBe(404);
    const after = await s.o.c.json("POST", "/api/inbox/read", { formId: s.formId }); expect(after.newTotal).toBe(0);
    await tick(); s.submit({ name: "C", message: "three" });
    expect((await s.o.c.json("GET", "/api/inbox")).newTotal).toBe(1);
    expect((await s.o.c.json("POST", "/api/inbox/read", {})).newTotal).toBe(0);
  });

  it("leaves out forms that are only in a template (a theme with no site)", async () => {
    const s = await setup(); const tpl = await s.o.c.json("POST", "/api/themes", { name: "Template" });
    await s.o.c.json("POST", `/api/themes/${tpl.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "form", settings: { title: "Get in touch" } }] });
    const inbox = await s.o.c.json("GET", "/api/inbox"); expect(inbox.forms.map((f: any) => f.title)).toEqual(["Contact"]);
    expect((await s.o.c.req("POST", "/api/inbox/read", { formId: "f_" + "0".repeat(20) })).status).toBe(404);
  });

  it("is kept per person and lists only forms the person may read", async () => {
    const s = await setup(); await s.o.c.json("GET", "/api/inbox");
    const ed = await addUser(s.b, "ed", "user"); expect((await ed.c.json("GET", "/api/inbox")).forms).toEqual([]);
    await grant(s.b, ed.id, s.site.id, "editor"); await ed.c.json("GET", "/api/inbox"); await tick();
    s.submit({ name: "A", message: "one" });
    expect((await ed.c.json("GET", "/api/inbox")).newTotal).toBe(1);
    await ed.c.json("POST", "/api/inbox/read", {});
    expect((await ed.c.json("GET", "/api/inbox")).newTotal).toBe(0); expect((await s.o.c.json("GET", "/api/inbox")).newTotal).toBe(1);
  });
});
