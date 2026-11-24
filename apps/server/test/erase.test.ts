import { describe, it, expect } from "vitest";
import { boot, setupOwner, PW } from "./helpers.ts";

const tables = (db: ReturnType<typeof boot>["db"]) => (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((r) => r.name);

describe("erase everything", () => {
  it("empties every table, including one added after the erase list was written", async () => {
    const b = boot(); const o = await setupOwner(b);
    b.db.exec("CREATE TABLE zz_future(x TEXT)"); b.db.prepare("INSERT INTO zz_future(x) VALUES('left behind?')").run();
    b.db.prepare("INSERT INTO sites(id,name,ghost_url,admin_key_enc,created) VALUES('s1','Blog','https://blog.example','x',1)").run();
    await o.c.json("POST", "/api/themes", { name: "Mine", siteId: "s1" });
    const r = await o.c.req("POST", "/api/account/erase", { password: PW, confirm: "DELETE" }); expect(r.status).toBe(200);
    const left = tables(b.db).map((t) => [t, (b.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n]).filter(([, n]) => n);
    expect(left).toEqual([]);
  });
});
