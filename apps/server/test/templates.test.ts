import { describe, expect, it } from "vitest";
import { boot, setupOwner } from "./helpers.ts";
import { openDb } from "../src/db.ts";
import { splitLinkedThemes } from "../src/splitThemes.ts";

const formIds = (doc: any): string[] => [doc.header, doc.footer, ...Object.values(doc.pages as Record<string, any[]>).flat()].map((s: any) => s?.settings?.formId).filter(Boolean);
async function world() {
  const b = boot(); const { c } = await setupOwner(b);
  const sid = "s1"; b.db.prepare("INSERT INTO sites(id,name,ghost_url,admin_key_enc,created) VALUES(?,?,?,?,?)").run(sid, "Site", "https://x.example", "x", Date.now());
  return { b, c, sid };
}
const headDoc = (b: any, id: string) => JSON.parse((b.db.prepare("SELECT h.doc FROM themes t JOIN history h ON h.theme_id=t.id AND h.seq=t.head WHERE t.id=?").get(id) as any).doc);

describe("templates and site themes (issue 215)", () => {
  it("apply copies the template, records its origin, and the two never affect each other", async () => {
    const { b, c, sid } = await world();
    const tpl = await c.json("POST", "/api/themes", { name: "Tpl", template: "starter" });
    expect(tpl.siteId).toBeNull();
    const r = await c.req("POST", `/api/themes/${tpl.id}/apply`, { siteId: sid });
    expect(r.status).toBe(201); const copy = await r.json();
    expect(copy.siteId).toBe(sid); expect(copy.originTemplateId).toBe(tpl.id); expect(copy.originName).toBe("Tpl");
    expect(b.db.prepare("SELECT 1 FROM versions WHERE theme_id=? AND kind='fork-base'").get(copy.id)).toBeTruthy();
    const a = formIds(headDoc(b, tpl.id)), z = formIds(headDoc(b, copy.id)); for (const f of z) expect(a).not.toContain(f);
    await c.req("POST", `/api/themes/${copy.id}/commands`, { commands: [{ type: "rename", name: "Changed" }] });
    expect(headDoc(b, tpl.id).name).not.toBe("Changed");
    await c.req("DELETE", `/api/themes/${tpl.id}`);
    const after = await c.json("GET", `/api/themes/${copy.id}`); expect(after.id).toBe(copy.id); expect(after.originName).toBeNull();
  });
  it("a linked theme cannot be moved, a site theme can be saved as a template, and a template cannot be deployed or applied from a site theme", async () => {
    const { b, c, sid } = await world();
    const t = await c.json("POST", "/api/themes", { name: "Mine", siteId: sid });
    expect((await c.req("PATCH", `/api/themes/${t.id}`, { siteId: null })).status).toBe(400);
    const saved = await (await c.req("POST", `/api/themes/${t.id}/save-as-template`, { name: "Saved" })).json();
    expect(saved.siteId).toBeNull(); expect(b.db.prepare("SELECT COUNT(*) n FROM auto_deploys WHERE theme_id=?").get(saved.id)).toEqual({ n: 0 });
    expect((await c.req("POST", `/api/themes/${t.id}/apply`, { siteId: sid })).status).toBe(400);
    expect((await c.req("POST", `/api/themes/${saved.id}/deploy`, { siteId: sid })).status).toBeGreaterThanOrEqual(400);
  });
  it("migration: the original row stays the site copy, a clean template is created, and a re-run does nothing", async () => {
    const b = boot(); const db = b.db;
    db.prepare("INSERT INTO sites(id,name,ghost_url,admin_key_enc,created) VALUES('s1','S','https://x.example','x',1)").run();
    const { c } = await setupOwner(b);
    const t = await c.json("POST", "/api/themes", { name: "Old", siteId: "s1" });
    db.exec("UPDATE themes SET origin_template_id=NULL"); // as if it predated templates
    db.prepare("INSERT INTO submissions(id,form_id,theme_id,data,created) VALUES('e1','f_x',?,'{}',1)").run(t.id);
    db.prepare("INSERT INTO auto_deploys(theme_id,enabled) VALUES(?,1)").run(t.id);
    const before = formIds(headDoc(b, t.id));
    expect(splitLinkedThemes(db)).toBe(1);
    const row = db.prepare("SELECT * FROM themes WHERE id=?").get(t.id) as any; expect(row.site_id).toBe("s1");
    const tpl = db.prepare("SELECT * FROM themes WHERE id=?").get(row.origin_template_id) as any;
    expect(tpl.site_id).toBeNull(); expect(tpl.name).toBe("Old (template)");
    for (const f of formIds(headDoc(b, tpl.id))) expect(before).not.toContain(f);
    expect(db.prepare("SELECT COUNT(*) n FROM submissions WHERE theme_id=?").get(t.id)).toEqual({ n: 1 });
    expect(db.prepare("SELECT enabled FROM auto_deploys WHERE theme_id=?").get(t.id)).toEqual({ enabled: 1 });
    expect(db.prepare("SELECT COUNT(*) n FROM auto_deploys WHERE theme_id=?").get(tpl.id)).toEqual({ n: 0 });
    expect(splitLinkedThemes(db)).toBe(0); expect((db.prepare("SELECT COUNT(*) n FROM themes").get() as any).n).toBe(2);
  });
});
