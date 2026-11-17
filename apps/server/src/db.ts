import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDb(file: string): DatabaseSync {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS owner(id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL, pw_hash TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS api_token(id INTEGER PRIMARY KEY CHECK(id=1), token_hash TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sites(id TEXT PRIMARY KEY, name TEXT NOT NULL, ghost_url TEXT NOT NULL, admin_key_enc TEXT NOT NULL, staff_token_enc TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS themes(id TEXT PRIMARY KEY, site_id TEXT REFERENCES sites(id) ON DELETE SET NULL, name TEXT NOT NULL, head INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS history(theme_id TEXT NOT NULL REFERENCES themes(id) ON DELETE CASCADE, seq INTEGER NOT NULL, doc TEXT NOT NULL, PRIMARY KEY(theme_id, seq));
CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, theme_id TEXT NOT NULL REFERENCES themes(id) ON DELETE CASCADE, kind TEXT NOT NULL, label TEXT, doc TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS assets(file TEXT PRIMARY KEY, mime TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS deploys(id TEXT PRIMARY KEY, theme_id TEXT NOT NULL, site_id TEXT, status TEXT NOT NULL, steps TEXT NOT NULL, error TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audits(id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, status TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, report TEXT, error TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS submissions(id TEXT PRIMARY KEY, form_id TEXT NOT NULL, theme_id TEXT NOT NULL, data TEXT NOT NULL, email TEXT, position INTEGER, member_status TEXT, ip_hash TEXT, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS submissions_form ON submissions(form_id, created);
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS missing(site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, path TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 1, first INTEGER NOT NULL, last INTEGER NOT NULL, referrer TEXT NOT NULL DEFAULT '', PRIMARY KEY(site_id, path));
CREATE TABLE IF NOT EXISTS my_sections(id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, settings TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT);`);
  // Lightweight migrations for columns added after the first release.
  const cols = (t: string) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
  for (const [col, ddl] of [["alt", "TEXT"], ["credit", "TEXT"], ["source", "TEXT"], ["width", "INTEGER"], ["height", "INTEGER"]] as const) if (!cols("assets").includes(col)) db.exec(`ALTER TABLE assets ADD COLUMN ${col} ${ddl}`);
  for (const [col, ddl] of [["kind", "TEXT NOT NULL DEFAULT 'page'"], ["page", "TEXT NOT NULL DEFAULT ''"]] as const) if (!cols("missing").includes(col)) db.exec(`ALTER TABLE missing ADD COLUMN ${col} ${ddl}`);
  if (!cols("themes").includes("favorite")) db.exec("ALTER TABLE themes ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0");
  return db;
}
