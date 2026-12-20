import type { Context, Hono } from "hono";
import { z } from "zod";
import { Theme, getDef, uid } from "@ghost-editor/core";
import { fail } from "./errors.ts";

type Row = Record<string, any>;
type Deps = {
  app: Hono; actor: (c: Context) => string;
  q: (sql: string, ...p: any[]) => Row[]; one: (sql: string, ...p: any[]) => Row | undefined; run: (sql: string, ...p: any[]) => unknown;
  audit: (actor: string, action: string, detail?: unknown) => void; now: () => number;
  loadTheme: (id: string) => { row: Row; doc: Theme }; pushDoc: (id: string, doc: Theme) => unknown; themeView: (row: any, doc: any) => Record<string, unknown>;
};

/** What is kept beside a theme: the Wardrobe of saved sections reusable in any theme, and a theme's version history (snapshot, list, restore). Returns `snapshot`, which deploys use. */
export function mountThemeStoreRoutes(d: Deps) {
  const { app, actor, q, one, run, audit, now, loadTheme, pushDoc, themeView } = d;
  // ---------- Wardrobe: saved sections reusable in any theme (FR-ED-16) ----------
  const mySectionView = (r: Row) => ({ id: r.id, name: r.name, type: r.type, settings: JSON.parse(r.settings), created: r.created });
  app.get("/api/my-sections", (c) => c.json(q("SELECT * FROM my_sections ORDER BY created DESC").map(mySectionView)));
  app.post("/api/my-sections", async (c) => {
    const b = z.object({ name: z.string().min(1).max(80), type: z.string(), settings: z.record(z.unknown()) }).parse(await c.req.json());
    const def = (() => { try { return getDef(b.type); } catch { return fail(400, `Unknown section type "${b.type}"`); } })();
    if (def.global) return fail(400, "Header and footer cannot be saved as sections");
    const settings = def.schema.parse(b.settings); const id = uid();
    run("INSERT INTO my_sections(id,name,type,settings,created) VALUES(?,?,?,?,?)", id, b.name, b.type, JSON.stringify(settings), now());
    return c.json(mySectionView(one("SELECT * FROM my_sections WHERE id=?", id)!), 201);
  });
  app.patch("/api/my-sections/:id", async (c) => {
    const b = z.object({ name: z.string().min(1).max(80) }).parse(await c.req.json());
    run("UPDATE my_sections SET name=? WHERE id=?", b.name, c.req.param("id"));
    return c.json(mySectionView(one("SELECT * FROM my_sections WHERE id=?", c.req.param("id")) ?? fail(404, "Not found")));
  });
  app.delete("/api/my-sections/:id", (c) => { run("DELETE FROM my_sections WHERE id=?", c.req.param("id")); return c.json({ ok: true }); });

  // ---------- versions ----------
  const snapshot = (id: string, kind: "manual" | "deploy" | "daily", label?: string) => {
    const { doc } = loadTheme(id); const vid = uid();
    run("INSERT INTO versions(id,theme_id,kind,label,doc,created) VALUES(?,?,?,?,?,?)", vid, id, kind, label ?? null, JSON.stringify(doc), now());
    return vid;
  };
  app.get("/api/themes/:id/versions", (c) => c.json(q("SELECT id,kind,label,created FROM versions WHERE theme_id=? ORDER BY created DESC", c.req.param("id"))));
  app.post("/api/themes/:id/versions", async (c) => {
    const b = z.object({ label: z.string().max(120).optional() }).parse(await c.req.json().catch(() => ({})));
    loadTheme(c.req.param("id")); return c.json({ id: snapshot(c.req.param("id"), "manual", b.label) }, 201);
  });
  app.post("/api/themes/:id/versions/:vid/restore", (c) => {
    const id = c.req.param("id"); loadTheme(id);
    const v = one("SELECT doc FROM versions WHERE id=? AND theme_id=?", c.req.param("vid"), id) ?? fail(404, "Version not found");
    pushDoc(id, Theme.parse(JSON.parse(v.doc))); audit(actor(c), "theme.restored", { id, version: c.req.param("vid") });
    const l = loadTheme(id); return c.json(themeView(l.row, l.doc));
  });

  /** The same lists and restore the routes above offer, for the MCP / API tools (access is checked by the caller). */
  const toolSvc = {
    listVersions: (id: string) => { loadTheme(id); return q("SELECT id,kind,label,created FROM versions WHERE theme_id=? ORDER BY created DESC LIMIT 100", id); },
    restoreVersion: (id: string, vid: string, by: string) => {
      loadTheme(id); const v = one("SELECT doc FROM versions WHERE id=? AND theme_id=?", vid, id) ?? fail(404, "Version not found");
      pushDoc(id, Theme.parse(JSON.parse(v.doc))); audit(by, "theme.restored", { id, version: vid });
      return { ok: true, themeId: id, restored: vid, note: "Restored as a new step: undo_theme goes back to what the theme was before." };
    },
    listMySections: () => q("SELECT * FROM my_sections ORDER BY created DESC").map(mySectionView),
    saveMySection: (name: string, themeId: string, sectionId: string, by: string) => {
      const { doc } = loadTheme(themeId); const sec = [doc.header, doc.footer, ...Object.values(doc.pages).flat()].find((x) => x.id === sectionId) ?? fail(404, "Section not found in that theme");
      const def = getDef(sec.type); if (def.global) return fail(400, "Header and footer cannot be saved as sections");
      const id = uid(); run("INSERT INTO my_sections(id,name,type,settings,created) VALUES(?,?,?,?,?)", id, name, sec.type, JSON.stringify(def.schema.parse(sec.settings)), now());
      audit(by, "wardrobe.saved", { id, type: sec.type }); return mySectionView(one("SELECT * FROM my_sections WHERE id=?", id)!);
    },
    getMySection: (id: string) => mySectionView(one("SELECT * FROM my_sections WHERE id=?", id) ?? fail(404, "Saved section not found")),
  };
  return { snapshot, toolSvc };
}
