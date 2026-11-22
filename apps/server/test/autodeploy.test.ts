import { describe, it, expect } from "vitest";
import { openDb } from "../src/db.ts";
import { AUTO_INTERVALS, dueThemeIds, getAuto, hashFiles, putAuto, recordHash, runAuto, type AutoDeps } from "../src/autoDeploy.ts";

const H = 3600_000;
const mk = () => { const db = openDb(":memory:"); db.prepare("INSERT INTO themes(id,site_id,name,head,created,updated) VALUES('t1',NULL,'T',0,1,1)").run(); return db; };
const DOC = { slug: "t" } as never;
type Out = Awaited<ReturnType<AutoDeps["deploy"]>>;
function fakes(o: { hash?: string; warnings?: string[]; out?: Out; source?: boolean } = {}) {
  const log: string[] = []; const audits: string[] = [];
  const deps: AutoDeps = {
    source: () => (o.source === false ? null : DOC),
    prepare: async () => ({ hash: o.hash ?? "h1", warnings: o.warnings ?? [] }),
    deploy: async () => { log.push("deploy"); return o.out ?? { result: "done" }; },
    audit: (a) => { audits.push(a); },
  };
  return { deps, log, audits };
}

describe("auto deploy store", () => {
  it("defaults, enabling and due list", () => {
    const db = mk();
    expect(getAuto(db, "t1")).toMatchObject({ enabled: false, everyHours: 24, mode: "pinned", fails: 0, lastHash: null, nextDue: null });
    const r = putAuto(db, "t1", { enabled: true, everyHours: 6 }, 1000);
    expect(r.nextDue).toBe(1000 + 6 * H);
    expect(() => putAuto(db, "t1", { everyHours: 5 }, 1000)).toThrow();
    expect(AUTO_INTERVALS).toEqual([1, 6, 12, 24, 168]);
    expect(dueThemeIds(db, 1000 + 6 * H - 1)).toEqual([]);
    expect(dueThemeIds(db, 1000 + 6 * H)).toEqual(["t1"]);
    putAuto(db, "t1", { enabled: false }, 1000); expect(dueThemeIds(db, 1e12)).toEqual([]);
  });
  it("hashFiles ignores insertion order and notices a changed byte", () => {
    const a = new Map<string, string | Uint8Array>([["a.txt", "x"], ["b.bin", new Uint8Array([1, 2])]]);
    const b = new Map<string, string | Uint8Array>([["b.bin", new Uint8Array([1, 2])], ["a.txt", "x"]]);
    expect(hashFiles(a)).toBe(hashFiles(b));
    const c = new Map<string, string | Uint8Array>([["b.bin", new Uint8Array([1, 3])], ["a.txt", "x"]]);
    expect(hashFiles(c)).not.toBe(hashFiles(a));
  });
});

describe("runAuto", () => {
  const on = (db: ReturnType<typeof mk>) => { putAuto(db, "t1", { enabled: true, everyHours: 6 }, 0); db.prepare("UPDATE auto_deploys SET last_hash='h1' WHERE theme_id='t1'").run(); };
  it("same hash: unchanged, no deploy", async () => {
    const db = mk(); on(db); const f = fakes();
    const r = await runAuto(db, "t1", f.deps, 5000);
    expect(r).toMatchObject({ lastStatus: "unchanged", nextDue: 5000 + 6 * H, lastRun: 5000 }); expect(f.log).toEqual([]); expect(f.audits).toEqual(["unchanged"]);
  });
  it("new hash: deploys once", async () => {
    const db = mk(); on(db); const f = fakes({ hash: "h2" });
    const r = await runAuto(db, "t1", f.deps, 5000);
    expect(r).toMatchObject({ lastStatus: "done", fails: 0 }); expect(f.log).toEqual(["deploy"]);
  });
  it("calendar warnings skip the run", async () => {
    const db = mk(); on(db); const f = fakes({ hash: "h2", warnings: ["Google Calendar “x” could not be read"] });
    const r = await runAuto(db, "t1", f.deps, 5000);
    expect(r.lastStatus).toBe("skipped"); expect(r.lastNote).toContain("could not be read"); expect(f.log).toEqual([]); expect(r.fails).toBe(0);
  });
  it("busy, other live theme and no site are skips, not failures", async () => {
    for (const out of [{ result: "busy" }, { result: "other-live-theme", liveTheme: "casper" }, { result: "no-site" }] as Out[]) {
      const db = mk(); on(db); const f = fakes({ hash: "h2", out });
      const r = await runAuto(db, "t1", f.deps, 5000);
      expect(r).toMatchObject({ lastStatus: "skipped", fails: 0 });
      if (out.result === "other-live-theme") expect(r.lastNote).toContain("casper");
    }
  });
  it("pauses after three failures; a success resets the count", async () => {
    const db = mk(); on(db); const bad = fakes({ hash: "h2", out: { result: "failed", error: "boom" } });
    expect((await runAuto(db, "t1", bad.deps, 1)).fails).toBe(1);
    expect((await runAuto(db, "t1", bad.deps, 2)).fails).toBe(2);
    const ok = fakes({ hash: "h2" }); expect((await runAuto(db, "t1", ok.deps, 3)).fails).toBe(0);
    await runAuto(db, "t1", bad.deps, 4); await runAuto(db, "t1", bad.deps, 5);
    const r = await runAuto(db, "t1", bad.deps, 6);
    expect(r).toMatchObject({ enabled: false, lastStatus: "paused", fails: 3 }); expect(bad.audits.at(-1)).toBe("paused");
  });
  it("a long gap runs once and reschedules from now", async () => {
    const db = mk(); on(db); const f = fakes({ hash: "h2" });
    const r = await runAuto(db, "t1", f.deps, 90 * 24 * H);
    expect(f.log).toEqual(["deploy"]); expect(r.nextDue).toBe(90 * 24 * H + 6 * H);
  });
  it("no document: skipped without throwing", async () => {
    const db = mk(); on(db); const f = fakes({ source: false });
    expect((await runAuto(db, "t1", f.deps, 5000)).lastStatus).toBe("skipped");
  });
  it("skips without preparing while a deploy of the theme is running", async () => {
    const db = mk(); on(db); const f = fakes({ hash: "h2" }); let prepared = false;
    const r = await runAuto(db, "t1", { ...f.deps, busy: () => true, prepare: async () => { prepared = true; return { hash: "h2", warnings: [] }; } }, 5000);
    expect(r).toMatchObject({ lastStatus: "skipped", fails: 0 }); expect(prepared).toBe(false); expect(f.log).toEqual([]);
  });
  it("skips when a deploy finished while it was preparing (its document is now old)", async () => {
    const db = mk(); on(db); const f = fakes({ hash: "h2" });
    const r = await runAuto(db, "t1", { ...f.deps, prepare: async () => { recordHash(db, "t1", "h9", "v2"); return { hash: "h2", warnings: [] }; } }, 5000);
    expect(r.lastStatus).toBe("skipped"); expect(f.log).toEqual([]);
  });
  it("does not switch a schedule back on, or undo an interval change, made during a run", async () => {
    const db = mk(); on(db); const f = fakes({ hash: "h2" });
    const r = await runAuto(db, "t1", { ...f.deps, deploy: async () => { putAuto(db, "t1", { enabled: false }, 1); putAuto(db, "t1", { everyHours: 12 }, 1); return { result: "done" }; } }, 5000);
    expect(r.enabled).toBe(false); expect(r.everyHours).toBe(12);
    const db2 = mk(); on(db2);
    const r2 = await runAuto(db2, "t1", { ...f.deps, deploy: async () => { putAuto(db2, "t1", { everyHours: 12 }, 1); return { result: "done" }; } }, 5000);
    expect(r2.nextDue).toBe(5000 + 12 * H);
  });
  it("counts concurrent failures from the current row", async () => {
    const db = mk(); on(db); const bad = fakes({ hash: "h2", out: { result: "failed", error: "x" } });
    const r = await runAuto(db, "t1", { ...bad.deps, deploy: async () => { db.prepare("UPDATE auto_deploys SET fails=1 WHERE theme_id='t1'").run(); return { result: "failed", error: "x" }; } }, 5000);
    expect(r.fails).toBe(2);
  });
});
