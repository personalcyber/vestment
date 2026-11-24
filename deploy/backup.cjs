// Update backup: a consistent copy of the editor's database, taken by deploy/updater.sh before it replaces the editor.
// Not an image file: the updater pipes this to `node -` inside the CURRENT container (docker compose run), so it works with any
// image, including one built before this script existed. It uses SQLite's own VACUUM INTO because the database is in WAL mode
// and copying the file alone would give a torn copy.
//   env: VESTMENT_DATA (default /data), GB_BACKUP_NAME (file name, [A-Za-z0-9._-]), GB_BACKUP_KEEP (default 5)
// prints "BACKUP_OK <name>" or "BACKUP_SKIPPED <why>" and exits 0; any other outcome exits 1 with the reason on stderr.
const fs = require("node:fs"), path = require("node:path");
const dir = process.env.VESTMENT_DATA || "/data";
const name = process.env.GB_BACKUP_NAME || "";
const keep = Math.max(1, Number(process.env.GB_BACKUP_KEEP) || 5);
const fail = (m) => { console.error(m); process.exit(1); };
if (!/^pre-update-[A-Za-z0-9._-]{1,80}\.db$/.test(name)) fail("GB_BACKUP_NAME must look like pre-update-<stamp>.db");
// Same rule as dbPath() in apps/server/src/db.ts (a test keeps them in agreement).
const legacy = path.join(dir, "ghostbuilder.db");
const db = fs.existsSync(legacy) ? legacy : path.join(dir, "vestment.db");
if (!fs.existsSync(db)) { console.log("BACKUP_SKIPPED no database yet"); process.exit(0); }
const { DatabaseSync } = require("node:sqlite");
const out = path.join(dir, "backups"); fs.mkdirSync(out, { recursive: true });
const final = path.join(out, name), tmp = path.join(out, `.${name}.part`);
fs.rmSync(tmp, { force: true });
try {
  const src = new DatabaseSync(db);
  try { src.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`); } finally { src.close(); }
  const copy = new DatabaseSync(tmp, { readOnly: true });
  try {
    const ok = copy.prepare("PRAGMA integrity_check").get();
    if (Object.values(ok)[0] !== "ok") throw new Error("the copy failed SQLite's integrity check");
  } finally { copy.close(); }
  fs.renameSync(tmp, final);   // only a complete, checked copy ever carries a final name
} catch (e) { fs.rmSync(tmp, { force: true }); fail(`could not back up the database: ${e && e.message || e}`); }
// Keep the newest `keep` (names start with the UTC time, so name order is time order).
const all = fs.readdirSync(out).filter((f) => /^pre-update-.*\.db$/.test(f)).sort();
for (const f of all.slice(0, Math.max(0, all.length - keep))) fs.rmSync(path.join(out, f), { force: true });
console.log(`BACKUP_OK ${name}`);
