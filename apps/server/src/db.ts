import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { migrateLegacyOwner } from "./users.ts";
import { splitLinkedThemes } from "./splitThemes.ts";

/** New installs use vestment.db; a data folder that already has the pre-rename ghostbuilder.db keeps using it. */
export function dbPath(dataDir: string): string {
  const legacy = join(dataDir, "ghostbuilder.db");
  return existsSync(legacy) ? legacy : join(dataDir, "vestment.db");
}

/** Every table in the database (no SQLite internals). Erase-all uses this instead of a hand-kept list, so a new table cannot be forgotten. */
export const dataTables = (db: DatabaseSync): string[] => (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((r) => r.name);

export function openDb(file: string): DatabaseSync {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS owner(id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL, pw_hash TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS api_token(id INTEGER PRIMARY KEY CHECK(id=1), token_hash TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sites(id TEXT PRIMARY KEY, name TEXT NOT NULL, ghost_url TEXT NOT NULL, admin_key_enc TEXT NOT NULL, staff_token_enc TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS themes(id TEXT PRIMARY KEY, site_id TEXT REFERENCES sites(id) ON DELETE SET NULL, name TEXT NOT NULL, head INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL);
/* Which themes.updated value each dashboard thumbnail (data/thumbs/<id>.png) was drawn from. Derived data: not exported, redrawn on a new install. */
CREATE TABLE IF NOT EXISTS theme_thumbs(theme_id TEXT PRIMARY KEY REFERENCES themes(id) ON DELETE CASCADE, updated INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS history(theme_id TEXT NOT NULL REFERENCES themes(id) ON DELETE CASCADE, seq INTEGER NOT NULL, doc TEXT NOT NULL, PRIMARY KEY(theme_id, seq));
CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, theme_id TEXT NOT NULL REFERENCES themes(id) ON DELETE CASCADE, kind TEXT NOT NULL, label TEXT, doc TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS assets(file TEXT PRIMARY KEY, mime TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS deploys(id TEXT PRIMARY KEY, theme_id TEXT NOT NULL, site_id TEXT, status TEXT NOT NULL, steps TEXT NOT NULL, error TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS auto_deploys(theme_id TEXT PRIMARY KEY REFERENCES themes(id) ON DELETE CASCADE, enabled INTEGER NOT NULL DEFAULT 0, every_hours INTEGER NOT NULL DEFAULT 24, mode TEXT NOT NULL DEFAULT 'pinned', last_run INTEGER, last_hash TEXT, pin_version TEXT, last_status TEXT, last_note TEXT, fails INTEGER NOT NULL DEFAULT 0, next_due INTEGER);
CREATE TABLE IF NOT EXISTS audits(id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, status TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, report TEXT, error TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS submissions(id TEXT PRIMARY KEY, form_id TEXT NOT NULL, theme_id TEXT NOT NULL, data TEXT NOT NULL, email TEXT, position INTEGER, member_status TEXT, ip_hash TEXT, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS submissions_form ON submissions(form_id, created);
CREATE TABLE IF NOT EXISTS rate_hits(key TEXT NOT NULL, win INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(key, win));
CREATE TABLE IF NOT EXISTS captcha_used(id TEXT PRIMARY KEY, exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS form_blocked(form_id TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(form_id, day, kind));
CREATE TABLE IF NOT EXISTS form_blocked_minute(form_id TEXT NOT NULL, minute INTEGER NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(form_id, minute, kind));
CREATE TABLE IF NOT EXISTS bulk_changes(id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, kind TEXT NOT NULL, actor TEXT NOT NULL, created INTEGER NOT NULL, summary TEXT NOT NULL, items TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS digest_subs(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, enabled INTEGER NOT NULL DEFAULT 0, every_hours INTEGER NOT NULL DEFAULT 24, recipient TEXT NOT NULL DEFAULT '', site_ids TEXT, form_ids TEXT, detail TEXT NOT NULL DEFAULT 'preview', since INTEGER NOT NULL DEFAULT 0, last_sent INTEGER, next_due INTEGER, last_error TEXT, fails INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS digest_marks(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, form_id TEXT NOT NULL, last_created INTEGER NOT NULL, last_id TEXT NOT NULL, PRIMARY KEY(user_id, form_id));
CREATE TABLE IF NOT EXISTS missing(site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, path TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 1, first INTEGER NOT NULL, last INTEGER NOT NULL, referrer TEXT NOT NULL DEFAULT '', PRIMARY KEY(site_id, path));
CREATE TABLE IF NOT EXISTS my_sections(id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, settings TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, display_name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL CHECK(role IN ('owner','admin','user')), pw_hash TEXT, status TEXT NOT NULL CHECK(status IN ('active','disabled','invited')), totp_secret_enc TEXT, totp_last_step INTEGER, created INTEGER NOT NULL, last_login INTEGER);
CREATE TABLE IF NOT EXISTS passkeys(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, credential_id TEXT NOT NULL UNIQUE, public_key BLOB NOT NULL, counter INTEGER NOT NULL DEFAULT 0, transports TEXT, name TEXT NOT NULL DEFAULT 'Passkey', created INTEGER NOT NULL, last_used INTEGER);
CREATE TABLE IF NOT EXISTS recovery_codes(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, code_hash));
CREATE TABLE IF NOT EXISTS site_members(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK(role IN ('viewer','editor','manager')), PRIMARY KEY(user_id, site_id));
CREATE TABLE IF NOT EXISTS invites(id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL, grants TEXT NOT NULL DEFAULT '[]', created_by TEXT, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS login_challenges(id TEXT PRIMARY KEY, user_id TEXT, kind TEXT NOT NULL, expires INTEGER NOT NULL, data TEXT, tries INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS api_tokens(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, scope TEXT NOT NULL CHECK(scope IN ('full','read')), expires INTEGER, created INTEGER NOT NULL, last_used INTEGER, revoked INTEGER NOT NULL DEFAULT 0);
`);
  // Lightweight migrations for columns added after the first release.
  const cols = (t: string) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
  for (const [col, ddl] of [["alt", "TEXT"], ["credit", "TEXT"], ["source", "TEXT"], ["width", "INTEGER"], ["height", "INTEGER"]] as const) if (!cols("assets").includes(col)) db.exec(`ALTER TABLE assets ADD COLUMN ${col} ${ddl}`);
  for (const [col, ddl] of [["kind", "TEXT NOT NULL DEFAULT 'page'"], ["page", "TEXT NOT NULL DEFAULT ''"]] as const) if (!cols("missing").includes(col)) db.exec(`ALTER TABLE missing ADD COLUMN ${col} ${ddl}`);
  if (!cols("theme_thumbs").includes("source")) db.exec("ALTER TABLE theme_thumbs ADD COLUMN source TEXT"); // who drew the picture: server, editor or dashboard
  if (!cols("digest_subs").includes("channel")) db.exec("ALTER TABLE digest_subs ADD COLUMN channel TEXT NOT NULL DEFAULT 'email'");
  for (const [col, ddl] of [["status", "TEXT NOT NULL DEFAULT 'ok'"], ["spam_reason", "TEXT"]] as const) if (!cols("submissions").includes(col)) db.exec(`ALTER TABLE submissions ADD COLUMN ${col} ${ddl}`);
  if (!cols("submissions").includes("notify_at")) db.exec("ALTER TABLE submissions ADD COLUMN notify_at INTEGER"); // when a digest may first report the entry: its confirmation for waitlist signups, else null (= created)
  for (const [col, ddl] of [["stage", "TEXT NOT NULL DEFAULT 'new'"], ["assignee", "TEXT"], ["due_at", "INTEGER"], ["priority", "TEXT NOT NULL DEFAULT 'normal'"], ["stage_at", "INTEGER"]] as const) if (!cols("submissions").includes(col)) db.exec(`ALTER TABLE submissions ADD COLUMN ${col} ${ddl}`); // follow-up tracking (the board)
  db.exec("CREATE TABLE IF NOT EXISTS submission_notes(id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE, author TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS submission_notes_sub ON submission_notes(submission_id, created)");
  db.exec("CREATE INDEX IF NOT EXISTS submissions_status ON submissions(form_id, status, created)");
  if (!cols("themes").includes("favorite")) db.exec("ALTER TABLE themes ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0");
  for (const [t, col, ddl] of [["sessions", "id", "TEXT"], ["sessions", "user_id", "TEXT"], ["sessions", "created", "INTEGER"], ["sessions", "last_seen", "INTEGER"], ["sessions", "ua", "TEXT"], ["sessions", "ip_hash", "TEXT"], ["sessions", "method", "TEXT"], ["themes", "created_by", "TEXT"],
    ["audit", "actor_user_id", "TEXT"], ["audit", "site_id", "TEXT"], ["audit", "theme_id", "TEXT"], ["audit", "ip_hash", "TEXT"], ["audit", "ua", "TEXT"], ["audit", "outcome", "TEXT"], ["audit", "prev_hash", "TEXT"], ["audit", "hash", "TEXT"]] as const)
    if (!cols(t).includes(col)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${col} ${ddl}`);
  db.exec("CREATE INDEX IF NOT EXISTS audit_site ON audit(site_id, id); CREATE INDEX IF NOT EXISTS audit_user ON audit(actor_user_id, id); CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);");
  for (const col of ["origin_template_id TEXT", "origin_head INTEGER"]) if (!cols("themes").includes(col.split(" ")[0])) db.exec(`ALTER TABLE themes ADD COLUMN ${col}`);
  migrateLegacyOwner(db);
  splitLinkedThemes(db); // issue 215: linked themes become site copies, each with a clean template
  return db;
}
