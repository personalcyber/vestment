import type { DatabaseSync } from "node:sqlite";
import { splitLinkedThemes } from "./splitThemes.ts";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate";
import { decrypt, encrypt } from "./crypto.ts";
import { openBundle, sealBundle } from "./bundle.ts";
import { HttpError } from "./errors.ts";

export const GROUPS = ["users", "sites", "themes", "library", "submissions", "settings"] as const;
export type Group = (typeof GROUPS)[number];
export type Groups = Record<Group, boolean>;
export const DEFAULT_GROUPS: Groups = { users: true, sites: true, themes: true, library: true, submissions: false, settings: true };
export const BUNDLE_FORMAT = 1;
const SAFE_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
type Row = Record<string, any>;

const aadTotp = (id: string) => `user:${id}:totp`;
const aadSite = (id: string, k: "admin" | "staff") => `site:${id}:${k}`;
const kvGroup = (key: string): Group | null =>
  key === "llm" || key === "llm_key" || key === "smtp" || key === "smtp_pass" || key === "security_policy" || key === "captcha_default" || key.startsWith("integration_") || key.startsWith("research_") ? "settings" : key.startsWith("blog_link:") || key.startsWith("smtp:site:") || key.startsWith("smtp_pass:site:") || key.startsWith("slack:site:") || key.startsWith("mattermost:site:") ? "sites" : null;

export interface Ctx { db: DatabaseSync; kek: Buffer; assetDir: string }
const all = (db: DatabaseSync, sql: string, ...p: any[]) => db.prepare(sql).all(...p) as Row[];
const columns = (db: DatabaseSync, t: string) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);

/** Read the chosen groups into plain JSON (secrets decrypted: the bundle is sealed under the passphrase afterwards). */
export function collect({ db, kek, assetDir }: Ctx, g: Groups): { data: Record<string, any>; files: Record<string, Uint8Array> } {
  const data: Record<string, any> = {}; const files: Record<string, Uint8Array> = {};
  if (g.users) {
    data.users = all(db, "SELECT * FROM users WHERE status<>'invited'").map(({ totp_secret_enc, totp_last_step, ...u }) => ({ ...u, totp_secret: totp_secret_enc ? decrypt(kek, totp_secret_enc, aadTotp(u.id)) : null }));
    data.recovery_codes = all(db, "SELECT * FROM recovery_codes"); data.api_tokens = all(db, "SELECT * FROM api_tokens WHERE revoked=0");
    data.digest_subs = all(db, "SELECT * FROM digest_subs");
  }
  if (g.users || g.sites) data.site_members = all(db, "SELECT * FROM site_members");
  if (g.sites) data.sites = all(db, "SELECT * FROM sites").map(({ admin_key_enc, staff_token_enc, ...s }) => ({ ...s, admin_key: decrypt(kek, admin_key_enc, aadSite(s.id, "admin")), staff_token: staff_token_enc ? decrypt(kek, staff_token_enc, aadSite(s.id, "staff")) : null }));
  if (g.themes) { data.themes = all(db, "SELECT * FROM themes"); data.history = all(db, "SELECT * FROM history"); data.versions = all(db, "SELECT * FROM versions"); data.auto_deploys = all(db, "SELECT * FROM auto_deploys"); }
  if (g.library) {
    data.my_sections = all(db, "SELECT * FROM my_sections"); data.assets = all(db, "SELECT * FROM assets");
    for (const a of data.assets as Row[]) { const p = join(assetDir, a.file); if (SAFE_FILE.test(a.file) && existsSync(p)) files[`assets/${a.file}`] = readFileSync(p); }
  }
  if (g.submissions) { data.submissions = all(db, "SELECT * FROM submissions"); data.submission_notes = all(db, "SELECT * FROM submission_notes"); }
  const kv: Record<string, string> = {};
  for (const { key, value } of all(db, "SELECT key, value FROM kv")) {
    const grp = kvGroup(key); if (!grp || !g[grp]) continue;
    kv[key] = key === "llm_key" ? decrypt(kek, value, "llm") : key === "smtp_pass" ? decrypt(kek, value, "smtp") : key.startsWith("smtp_pass:site:") ? decrypt(kek, value, `smtp:site:${key.slice(15)}`) : key.startsWith("slack:site:") || key.startsWith("mattermost:site:") ? decrypt(kek, value, key) : key === "research_firecrawl_key" ? decrypt(kek, value, "research:firecrawl") : key.startsWith("integration_") ? decrypt(kek, value, `integration:${key.slice(12)}`) : value;
  }
  data.kv = kv;
  return { data, files };
}

export const countOf = (data: Record<string, any>) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? v.length : Object.keys(v).length]));

export async function exportBundle(ctx: Ctx, g: Groups, passphrase: string, generator = "Vestment"): Promise<Buffer> {
  const { data, files } = collect(ctx, g);
  const manifest = { format: BUNDLE_FORMAT, generator, created: new Date().toISOString(), groups: g, counts: countOf(data), files: Object.keys(files).length };
  const zip = zipSync({ "manifest.json": strToU8(JSON.stringify(manifest)), "data.json": strToU8(JSON.stringify(data)), ...files }, { level: 6 });
  return sealBundle(zip, passphrase);
}

export interface ImportResult { dryRun: boolean; groups: Groups; inserted: Record<string, number>; skipped: Record<string, number>; warnings: string[] }

/** Insert one row using only the columns the target table has. Returns false when it already exists (PRIMARY KEY or UNIQUE conflict). */
function put(db: DatabaseSync, table: string, row: Row, cache: Map<string, string[]>): boolean {
  let cols = cache.get(table); if (!cols) { cols = columns(db, table); cache.set(table, cols); }
  const use = Object.keys(row).filter((k) => cols!.includes(k));
  return Number(db.prepare(`INSERT OR IGNORE INTO ${table}(${use.join(",")}) VALUES(${use.map(() => "?").join(",")})`).run(...use.map((k) => row[k] ?? null)).changes) > 0;
}

export async function importBundle(ctx: Ctx, bytes: Uint8Array, passphrase: string, opts: { dryRun?: boolean; groups?: Partial<Groups> } = {}): Promise<ImportResult> {
  const { db, kek, assetDir } = ctx;
  let entries: Record<string, Uint8Array>;
  try { entries = unzipSync(await openBundle(bytes, passphrase)); } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, "The bundle is damaged."); }
  let manifest: Row, data: Row;
  try { manifest = JSON.parse(strFromU8(entries["manifest.json"])); data = JSON.parse(strFromU8(entries["data.json"])); } catch { throw new HttpError(400, "The bundle is damaged."); }
  if (typeof manifest.format === "number" && manifest.format > BUNDLE_FORMAT) throw new HttpError(400, "This bundle was made by a newer Vestment; update this editor first.");
  if (manifest.format !== BUNDLE_FORMAT) throw new HttpError(400, "The bundle is damaged.");
  const has: Groups = { ...DEFAULT_GROUPS, ...Object.fromEntries(GROUPS.map((g) => [g, !!manifest.groups?.[g]])) } as Groups;
  const want = Object.fromEntries(GROUPS.map((g) => [g, has[g] && opts.groups?.[g] !== false])) as Groups;
  const inserted: Record<string, number> = {}, skipped: Record<string, number> = {}, warnings: string[] = []; const cache = new Map<string, string[]>();
  const add = (t: string, ok: boolean) => { (ok ? inserted : skipped)[t] = ((ok ? inserted : skipped)[t] ?? 0) + 1; };
  const rows = (k: string): Row[] => (Array.isArray(data[k]) ? data[k] : []);
  const ownerExists = !!db.prepare("SELECT 1 FROM users WHERE role='owner'").get();
  const newUsers = new Set<string>(), newSites = new Set<string>();

  const written: [string, Uint8Array][] = [];
  db.exec("BEGIN");
  try {
    if (want.users) for (const u of rows("users")) {
      const { totp_secret, ...rest } = u; const clash = db.prepare("SELECT 1 FROM users WHERE id=? OR username=?").get(u.id, u.username);
      if (clash) { add("users", false); continue; }
      if (rest.role === "owner" && ownerExists) { rest.role = "admin"; warnings.push(`${u.username} was the owner there; imported as an admin because this install already has an owner.`); }
      rest.totp_secret_enc = totp_secret ? encrypt(kek, totp_secret, aadTotp(u.id)) : null;
      add("users", put(db, "users", rest, cache)); newUsers.add(u.id);
    }
    if (want.sites) for (const s of rows("sites")) {
      const { admin_key, staff_token, ...rest } = s; if (db.prepare("SELECT 1 FROM sites WHERE id=?").get(s.id)) { add("sites", false); continue; }
      rest.admin_key_enc = encrypt(kek, admin_key, aadSite(s.id, "admin")); rest.staff_token_enc = staff_token ? encrypt(kek, staff_token, aadSite(s.id, "staff")) : null;
      add("sites", put(db, "sites", rest, cache)); newSites.add(s.id);
    }
    if (want.themes) {
      const themeIds = new Set<string>();
      for (const t of rows("themes")) {
        const row = { ...t, site_id: t.site_id && db.prepare("SELECT 1 FROM sites WHERE id=?").get(t.site_id) ? t.site_id : null };
        if (t.site_id && !row.site_id) warnings.push(`Theme "${t.name}" was linked to a site that is not in this install; it is imported unlinked.`);
        const ok = put(db, "themes", row, cache); add("themes", ok); if (ok) themeIds.add(t.id);
      }
      for (const h of rows("history")) if (themeIds.has(h.theme_id)) add("history", put(db, "history", h, cache));
      for (const v of rows("versions")) if (themeIds.has(v.theme_id)) add("versions", put(db, "versions", v, cache));
      // Schedules arrive switched off: the old editor may still be running, and two editors must not push to one site.
      for (const a of rows("auto_deploys")) if (themeIds.has(a.theme_id)) add("auto_deploys", put(db, "auto_deploys", { ...a, enabled: 0, fails: 0, next_due: null }, cache));
      splitLinkedThemes(db); // a bundle from before templates existed: split its linked themes the same way the upgrade does
    }
    if (want.library) {
      for (const m of rows("my_sections")) add("my_sections", put(db, "my_sections", m, cache));
      for (const a of rows("assets")) {
        const bytes = entries[`assets/${a.file}`]; if (!SAFE_FILE.test(a.file) || !bytes) { warnings.push(`Picture ${String(a.file).slice(0, 40)} is missing from the bundle.`); continue; }
        const ok = put(db, "assets", a, cache); add("assets", ok); if (ok && !existsSync(join(assetDir, a.file))) written.push([a.file, bytes]);
      }
    }
    if (want.submissions) {
      for (const s of rows("submissions")) add("submissions", put(db, "submissions", s, cache));
      for (const n of rows("submission_notes")) if (db.prepare("SELECT 1 FROM submissions WHERE id=?").get(n.submission_id)) put(db, "submission_notes", n, cache);
    }
    if (want.users || want.sites) for (const m of rows("site_members")) {
      const bothThere = db.prepare("SELECT 1 FROM users WHERE id=?").get(m.user_id) && db.prepare("SELECT 1 FROM sites WHERE id=?").get(m.site_id);
      if (bothThere && (newUsers.has(m.user_id) || newSites.has(m.site_id))) add("site_members", put(db, "site_members", m, cache));
    }
    if (want.users) {
      for (const r of rows("recovery_codes")) if (newUsers.has(r.user_id)) add("recovery_codes", put(db, "recovery_codes", r, cache));
      for (const t of rows("api_tokens")) if (newUsers.has(t.user_id)) add("api_tokens", put(db, "api_tokens", t, cache));
      // Digests arrive switched off, like schedules: the old editor may still be sending them. Switching one on starts from that moment, so no markers travel.
      for (const r of rows("digest_subs")) if (newUsers.has(r.user_id)) add("digest_subs", put(db, "digest_subs", { ...r, enabled: 0, fails: 0, next_due: null, last_error: null }, cache));
    }
    for (const [key, value] of Object.entries((data.kv ?? {}) as Record<string, string>)) {
      const grp = kvGroup(key); if (!grp || !want[grp] || db.prepare("SELECT 1 FROM kv WHERE key=?").get(key)) { if (grp && want[grp]) add("settings", false); continue; }
      if (/^(smtp(_pass)?|slack|mattermost):site:/.test(key) && !db.prepare("SELECT 1 FROM sites WHERE id=?").get(key.split(":")[2])) { const w = "A site's own mail server, Slack or Mattermost webhook was skipped because its site is not in this install."; if (!warnings.includes(w)) warnings.push(w); continue; }
      const stored = key === "llm_key" ? encrypt(kek, value, "llm") : key === "smtp_pass" ? encrypt(kek, value, "smtp") : key.startsWith("smtp_pass:site:") ? encrypt(kek, value, `smtp:site:${key.slice(15)}`) : key.startsWith("slack:site:") || key.startsWith("mattermost:site:") ? encrypt(kek, value, key) : key === "research_firecrawl_key" ? encrypt(kek, value, "research:firecrawl") : key.startsWith("integration_") ? encrypt(kek, value, `integration:${key.slice(12)}`) : value;
      db.prepare("INSERT INTO kv(key,value) VALUES(?,?)").run(key, stored); add("settings", true);
    }
    if (opts.dryRun) db.exec("ROLLBACK"); else db.exec("COMMIT");
  } catch (e) { try { db.exec("ROLLBACK"); } catch { /* already closed */ } throw e instanceof HttpError ? e : new HttpError(400, `The bundle could not be imported: ${(e as Error).message}`); }
  if (!opts.dryRun && written.length) { mkdirSync(assetDir, { recursive: true }); for (const [f, b] of written) writeFileSync(join(assetDir, f), b); }
  return { dryRun: !!opts.dryRun, groups: want, inserted, skipped, warnings };
}
