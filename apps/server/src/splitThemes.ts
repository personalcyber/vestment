import type { DatabaseSync } from "node:sqlite";
import { newFormKey, uid, type Theme } from "@ghost-editor/core";

/** A copy of a theme document with every form key regenerated, so two themes never share form entries. */
export function withFreshFormKeys(doc: Theme, name?: string): Theme {
  const copy = JSON.parse(JSON.stringify(doc)) as Theme; if (name) copy.name = name; // the row name follows the document name
  for (const s of [copy.header, copy.footer, ...Object.values(copy.pages).flat()]) if (s && typeof (s.settings as any)?.formId === "string") (s.settings as any).formId = newFormKey();
  return copy;
}

const headDoc = (db: DatabaseSync, id: string, head: number): string | undefined => (db.prepare("SELECT doc FROM history WHERE theme_id=? AND seq=?").get(id, head) as { doc: string } | undefined)?.doc;

/** Make a site theme from a template document: a new row linked to `siteId`, with a fork-base snapshot for a later sync. */
export function insertForkOf(db: DatabaseSync, tpl: { id: string; head: number; name: string }, doc: Theme, siteId: string, name: string, by: string | null): string {
  const id = uid(); const t = Date.now();
  db.prepare("INSERT INTO themes(id,site_id,name,head,created,updated,created_by,origin_template_id,origin_head) VALUES(?,?,?,0,?,?,?,?,?)").run(id, siteId, name, t, t, by, tpl.id, tpl.head);
  db.prepare("INSERT INTO history(theme_id,seq,doc) VALUES(?,0,?)").run(id, JSON.stringify(withFreshFormKeys(doc, name)));
  db.prepare("INSERT INTO versions(id,theme_id,kind,label,doc,created) VALUES(?,?,'fork-base',?,?,?)").run(uid(), id, `From template ${tpl.name}`, JSON.stringify(doc), t);
  return id;
}

/** A new template (no site) holding a copy of a site theme's current design. */
export function insertTemplateFrom(db: DatabaseSync, doc: Theme, name: string, by: string | null): string {
  const id = uid(); const t = Date.now();
  db.prepare("INSERT INTO themes(id,site_id,name,head,created,updated,created_by) VALUES(?,NULL,?,0,?,?,?)").run(id, name, t, t, by);
  db.prepare("INSERT INTO history(theme_id,seq,doc) VALUES(?,0,?)").run(id, JSON.stringify(withFreshFormKeys(doc, name)));
  return id;
}

/**
 * One-time split (issue 215). Every theme linked to a site keeps its row and id (history, deploys, schedule, entries stay attached) and becomes the
 * site's own copy; a clean template is created from its current design. A row with `origin_template_id` is already handled, so re-running does nothing.
 */
export function splitLinkedThemes(db: DatabaseSync): number {
  const rows = db.prepare("SELECT id,name,head,created_by FROM themes WHERE site_id IS NOT NULL AND origin_template_id IS NULL").all() as { id: string; name: string; head: number; created_by: string | null }[];
  let n = 0;
  for (const r of rows) {
    const raw = headDoc(db, r.id, r.head); if (!raw) continue;
    db.exec("SAVEPOINT split_theme"); // a savepoint, so this also works inside an import transaction
    try {
      const tid = insertTemplateFrom(db, JSON.parse(raw) as Theme, `${r.name} (template)`.slice(0, 80), r.created_by);
      db.prepare("UPDATE themes SET origin_template_id=?, origin_head=0 WHERE id=?").run(tid, r.id);
      db.exec("RELEASE split_theme"); n++;
    } catch (e) { db.exec("ROLLBACK TO split_theme"); db.exec("RELEASE split_theme"); throw e; }
  }
  return n;
}
