import { describe, it, expect } from "vitest";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boot, setupOwner, addUser, type Booted } from "./helpers.ts";

const CUR = "a".repeat(40), NEW = "b".repeat(40);
const gh = (calls: string[] = [], over: Record<string, any> = {}) => async (url: string) => {
  calls.push(url);
  if (url.endsWith("/commits/main")) return { sha: NEW, html_url: "https://github.com/x/y/commit/" + NEW, commit: { message: "Newest change\n\nbody", committer: { date: "2026-11-21T10:00:00Z" } }, ...over.head };
  if (url.includes("/compare/")) return { status: "ahead", ahead_by: 2, commits: [{ sha: "1".repeat(40), commit: { message: "First", author: { date: "2026-11-20T10:00:00Z" } } }, { sha: NEW, commit: { message: "Newest change", author: { date: "2026-11-21T10:00:00Z" } } }], ...over.cmp };
  throw new Error("unexpected " + url);
};
const mk = (extra: Record<string, any> = {}) => { const dir = mkdtempSync(join(tmpdir(), "gb-upd-")); const calls: string[] = []; const b = boot({ updates: { dir, commit: CUR, built: "2026-11-01T00:00:00Z", version: "0.1.0", fetchJson: gh(calls), ...extra } }); return { b, dir, calls }; };
const beat = (dir: string, at = new Date().toISOString()) => writeFileSync(join(dir, "watcher.json"), JSON.stringify({ at, commit: CUR }));

describe("in-app updates", () => {
  it("shows what is running, what GitHub has, and the commits in between", async () => {
    const { b, calls } = mk(); const o = await setupOwner(b); const s = await o.c.json("GET", "/api/update/status");
    expect(s.current).toEqual({ version: "0.1.0", commit: CUR, built: "2026-11-01T00:00:00Z" });
    expect(s.available).toBe(true); expect(s.latest.sha).toBe(NEW); expect(s.latest.message).toBe("Newest change"); expect(s.latest.ahead).toBe(2);
    expect(s.latest.commits.map((c: any) => c.message)).toEqual(["Newest change", "First"]); expect(s.state).toBe("idle"); expect(s.watcher.active).toBe(false);
    expect(calls.some((u) => u.includes(`/compare/${CUR}...${NEW}`))).toBe(true);
    await o.c.json("GET", "/api/update/status"); expect(calls.length).toBe(2); // second look is answered from the cache
  });
  it("says up to date when the commits match, and 'ahead of GitHub' is not an update", async () => {
    const same = mk({ commit: NEW }); const o = await setupOwner(same.b); const s = await o.c.json("GET", "/api/update/status"); expect(s.available).toBe(false); expect(s.latest.relation).toBe("identical");
    const behind = mk({ fetchJson: gh([], { cmp: { status: "behind", ahead_by: 0, commits: [] } }) }); const o2 = await setupOwner(behind.b); expect((await o2.c.json("GET", "/api/update/status")).available).toBe(false);
  });
  it("copes with an unknown build, a GitHub error, and the check being switched off", async () => {
    const un = mk({ commit: "unknown" }); const s = await (await setupOwner(un.b)).c.json("GET", "/api/update/status"); expect(s.current.commit).toBe(""); expect(s.available).toBe(false); expect(s.latest.sha).toBe(NEW);
    const err = mk({ fetchJson: async () => { throw new Error("GitHub is rate-limiting update checks; try again later."); } }); const e = await (await setupOwner(err.b)).c.json("GET", "/api/update/status"); expect(e.latest.error).toMatch(/rate-limiting/); expect(e.available).toBe(false);
    const off = mk({ check: false, fetchJson: async () => { throw new Error("must not be called"); } }); expect((await (await setupOwner(off.b)).c.json("GET", "/api/update/status")).latest.disabled).toBe(true);
  });
  it("only the owner can look or ask, an API token cannot ask, and a request needs a fresh sign-in", async () => {
    const { b, dir } = mk(); const o = await setupOwner(b); beat(dir); const adm = await addUser(b, "adm", "admin");
    expect((await adm.c.req("GET", "/api/update/status")).status).toBe(403); expect((await adm.c.req("POST", "/api/update/request", {})).status).toBe(403);
    expect((await b.client().req("GET", "/api/update/status")).status).toBe(401);
    const tok = await b.app.request("/api/update/request", { method: "POST", headers: { authorization: `Bearer ${o.apiToken}`, "content-type": "application/json", "x-gb-csrf": "1" }, body: "{}" }); expect(tok.status).toBe(403);
    expect(existsSync(join(dir, "request.json"))).toBe(false);
  });
  it("refuses to queue an update when no host updater has checked in", async () => {
    const { b, dir } = mk(); const o = await setupOwner(b); const r = await o.c.req("POST", "/api/update/request", {}); expect(r.status).toBe(409); expect((await r.json()).code).toBe("no_watcher");
    beat(dir, new Date(Date.now() - 10 * 60_000).toISOString()); expect((await o.c.req("POST", "/api/update/request", {})).status).toBe(409); expect(existsSync(join(dir, "request.json"))).toBe(false);
  });
  it("queues one request, audits it, and reports the updater's progress and result", async () => {
    const { b, dir } = mk(); const o = await setupOwner(b); beat(dir);
    const r = await o.c.req("POST", "/api/update/request", {}); expect(r.status).toBe(200); const { id } = await r.json();
    const file = JSON.parse(readFileSync(join(dir, "request.json"), "utf8")); expect(file).toMatchObject({ id, by: "owner", from: CUR });
    expect((await o.c.req("POST", "/api/update/request", {})).status).toBe(409);
    expect((await o.c.json("GET", "/api/update/status")).state).toBe("requested");
    expect((b.db.prepare("SELECT action FROM audit WHERE action='update.request'").get() as any)?.action).toBe("update.request");
    // the host updater takes the request and starts
    require("node:fs").rmSync(join(dir, "request.json")); writeFileSync(join(dir, "status.json"), JSON.stringify({ id, state: "running", step: "Building", startedAt: new Date().toISOString(), message: "Building" })); writeFileSync(join(dir, "update.log"), "line one\nline two\n");
    let s = await o.c.json("GET", "/api/update/status"); expect(s.state).toBe("running"); expect(s.log).toEqual(["line one", "line two"]); expect((await o.c.req("POST", "/api/update/request", {})).status).toBe(409);
    writeFileSync(join(dir, "status.json"), JSON.stringify({ id, state: "done", step: "Done", from: CUR, to: NEW, startedAt: "2026-11-21T10:00:00Z", finishedAt: "2026-11-21T10:02:00Z", message: "Updated" }));
    s = await o.c.json("GET", "/api/update/status"); expect(s.state).toBe("done"); expect(s.last).toMatchObject({ from: CUR, to: NEW, message: "Updated" });
  });
  it("treats a run that never finishes as failed after twenty minutes", async () => {
    const { b, dir } = mk(); const o = await setupOwner(b); writeFileSync(join(dir, "status.json"), JSON.stringify({ id: "x", state: "running", startedAt: new Date(Date.now() - 30 * 60_000).toISOString() }));
    expect((await o.c.json("GET", "/api/update/status")).state).toBe("failed");
  });
});
