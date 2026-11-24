import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dbPath } from "../src/db.ts";

const SCRIPT = readFileSync(resolve(__dirname, "../../../deploy/backup.cjs"), "utf8");
/** Run the update-backup script the way deploy/updater.sh does: on stdin to `node -`, with the data folder in the environment. */
const run = (dir: string, name: string, extra: Record<string, string> = {}) => {
  const r = spawnSync(process.execPath, ["-"], { input: SCRIPT, encoding: "utf8", env: { PATH: process.env.PATH!, VESTMENT_DATA: dir, GB_BACKUP_NAME: name, ...extra } });
  return { status: r.status, out: r.stdout.trim(), err: r.stderr };
};
const made = () => mkdtempSync(join(tmpdir(), "gb-backup-"));
const wal = (file: string) => { const d = new DatabaseSync(file); d.exec("PRAGMA journal_mode=WAL; CREATE TABLE t (n INTEGER); INSERT INTO t VALUES (1),(2),(3)"); return d; };

describe("deploy/backup.cjs (update backup)", () => {
  it("copies a WAL database that is still open and has uncheckpointed writes, and the copy checks out", () => {
    const dir = made(); const live = wal(join(dir, "vestment.db")); live.exec("INSERT INTO t VALUES (4)");
    expect(readFileSync(join(dir, "vestment.db-wal")).length, "the writes are still in the -wal file").toBeGreaterThan(0);
    const r = run(dir, "pre-update-20261124T000000Z-aaaaaaa.db"); expect(r, r.err).toMatchObject({ status: 0, out: "BACKUP_OK pre-update-20261124T000000Z-aaaaaaa.db" });
    const copy = new DatabaseSync(join(dir, "backups", "pre-update-20261124T000000Z-aaaaaaa.db"), { readOnly: true });
    expect(copy.prepare("SELECT count(*) AS c FROM t").get()).toEqual({ c: 4 }); copy.close();
    live.exec("INSERT INTO t VALUES (5)"); expect(live.prepare("SELECT count(*) AS c FROM t").get()).toEqual({ c: 5 }); live.close();   // the live database is untouched
  });
  it("keeps only the newest five, leaves no partial file, and ignores other files in the folder", () => {
    const dir = made(); wal(join(dir, "vestment.db")).close();
    for (let i = 1; i <= 7; i++) expect(run(dir, `pre-update-2026112${i}T000000Z-bbbbbbb.db`).status).toBe(0);
    writeFileSync(join(dir, "backups", "notes.txt"), "mine");
    const files = readdirSync(join(dir, "backups")).sort();
    expect(files).toEqual(["notes.txt", ...[3, 4, 5, 6, 7].map((i) => `pre-update-2026112${i}T000000Z-bbbbbbb.db`)]);
    expect(run(dir, "pre-update-20261128T000000Z-bbbbbbb.db", { GB_BACKUP_KEEP: "2" }).status).toBe(0);
    expect(readdirSync(join(dir, "backups")).filter((f) => f.endsWith(".db")).length).toBe(2);
  });
  it("skips, successfully, when there is no database yet", () => {
    const dir = made(); const r = run(dir, "pre-update-20261124T000000Z-ccccccc.db"); expect(r).toMatchObject({ status: 0, out: "BACKUP_SKIPPED no database yet" }); expect(existsSync(join(dir, "backups"))).toBe(false);
  });
  it("uses the same database file as the server: the pre-rename ghostbuilder.db wins when it exists", () => {
    const dir = made(); wal(join(dir, "vestment.db")).close(); const legacy = wal(join(dir, "ghostbuilder.db")); legacy.exec("INSERT INTO t VALUES (99)"); legacy.close();
    expect(dbPath(dir)).toBe(join(dir, "ghostbuilder.db"));
    expect(run(dir, "pre-update-20261124T000000Z-ddddddd.db").status).toBe(0);
    const c = new DatabaseSync(join(dir, "backups", "pre-update-20261124T000000Z-ddddddd.db"), { readOnly: true }); expect(c.prepare("SELECT count(*) AS c FROM t").get()).toEqual({ c: 4 }); c.close();
    const fresh = made(); wal(join(fresh, "vestment.db")).close(); expect(dbPath(fresh)).toBe(join(fresh, "vestment.db"));
  });
  it("fails, with the reason, on a bad name or a database that is not SQLite, and leaves nothing behind", () => {
    const dir = made(); wal(join(dir, "vestment.db")).close();
    for (const bad of ["", "../evil.db", "pre-update-x/../../y.db", "backup.db"]) expect(run(dir, bad).status, bad).toBe(1);
    writeFileSync(join(dir, "vestment.db"), "this is not a database"); const r = run(dir, "pre-update-20261124T000000Z-eeeeeee.db");
    expect(r.status).toBe(1); expect(r.err).toMatch(/could not back up the database/); expect(readdirSync(join(dir, "backups"))).toEqual([]);
  });
});
