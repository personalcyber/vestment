import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { samplePosts } from "../src/sample.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
type Post = { id: string; title: string; tags: string[]; status: string };
let posts: Post[] = []; let tags: { id: string; slug: string; name: string }[] = []; let seq = 0; const urls: string[] = []; let failAt = -1; let created = 0;
const slugOf = (n: string) => (n.startsWith("#") ? "hash-" : "") + n.replace(/^#/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
let srv: Server; let base = "";
beforeAll(async () => {
  srv = createServer(async (req, res) => {
    const ch: Buffer[] = []; for await (const c of req) ch.push(c as Buffer); const raw = Buffer.concat(ch).toString(); const url = req.url ?? ""; urls.push(`${req.method} ${url}`);
    res.setHeader("content-type", "application/json"); const body = raw ? JSON.parse(raw) : {};
    if (req.method === "POST" && url.startsWith("/ghost/api/admin/posts/")) {
      if (created++ === failAt) { res.statusCode = 500; return res.end(JSON.stringify({ errors: [{ message: "Ghost exploded" }] })); }
      const p = body.posts[0]; for (const t of p.tags) if (!tags.some((x) => x.slug === (t.slug ?? slugOf(t.name)))) tags.push({ id: `t${++seq}`, slug: t.slug ?? slugOf(t.name), name: t.name });
      posts.push({ id: `p${++seq}`, title: p.title, tags: p.tags.map((t: any) => t.slug ?? slugOf(t.name)), status: p.status }); return res.end(JSON.stringify({ posts: [{ id: `p${seq}` }] }));
    }
    const filter = /filter=([^&]+)/.exec(url)?.[1]; if (req.method === "GET" && url.includes("/posts/") && filter) { const slug = decodeURIComponent(filter).replace("tag:", ""); return res.end(JSON.stringify({ posts: posts.filter((p) => p.tags.includes(slug)).map((p) => ({ id: p.id })) })); }
    let m = /\/posts\/(\w+)\/$/.exec(url); if (req.method === "DELETE" && m) { posts = posts.filter((p) => p.id !== m![1]); res.statusCode = 204; return res.end(); }
    m = /\/tags\/slug\/([\w-]+)\/$/.exec(url); if (m) { const t = tags.find((x) => x.slug === m![1]); if (!t) { res.statusCode = 404; return res.end(JSON.stringify({ errors: [{ message: "nf" }] })); } return res.end(JSON.stringify({ tags: [t] })); }
    m = /\/tags\/(\w+)\/$/.exec(url); if (req.method === "DELETE" && m) { tags = tags.filter((t) => t.id !== m![1]); res.statusCode = 204; return res.end(); }
    res.end("{}");
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(srv.address() as any).port}`;
});
afterAll(() => { srv.close(); });
beforeEach(() => { posts = [{ id: "keep1", title: "A real post", tags: ["news"], status: "published" }]; tags = [{ id: "tkeep", slug: "news", name: "News" }]; urls.length = 0; failAt = -1; created = 0; });

async function boot() {
  const dataDir = mkdtempSync(join(tmpdir(), "gb-smp-")); const app = createApp({ db: openDb(":memory:"), kek: randomBytes(32), dataDir }); let cookie = "";
  const call = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json";
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await call("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  const site = await (await call("POST", "/api/sites", { name: "S", ghostUrl: base, adminKey: KEY })).json();
  return { call, site, app, dataDir, setCookie: (c: string) => (cookie = c), getCookie: () => cookie };
}

describe("sample content", () => {
  it("adds published sample posts tagged internally, emails nobody, and refuses to add twice", async () => {
    const { call, site } = await boot();
    expect(await (await call("GET", `/api/sites/${site.id}/sample-content`)).json()).toEqual({ count: 0 });
    const r = await call("POST", `/api/sites/${site.id}/sample-content`, { count: 5 }); expect(r.status).toBe(201); expect(await r.json()).toEqual({ created: 5 });
    const mine = posts.filter((p) => p.id !== "keep1"); expect(mine).toHaveLength(5); expect(mine.every((p) => p.status === "published" && p.tags.includes("hash-gb-sample") && p.tags.includes("gb-sample-topic"))).toBe(true);
    expect(urls.filter((u) => u.startsWith("POST") && u.includes("/posts/")).every((u) => !/newsletter|email/i.test(u))).toBe(true); // no newsletter parameter => nobody is emailed
    expect((await (await call("GET", `/api/sites/${site.id}/sample-content`)).json()).count).toBe(5);
    expect((await call("POST", `/api/sites/${site.id}/sample-content`, {})).status).toBe(409);
    expect((await call("POST", `/api/sites/${site.id}/sample-content`, { count: 99 })).status).toBe(400);
  });
  it("removes only what it created, leaves your real posts and tags alone, and is repeatable", async () => {
    const { call, site } = await boot(); await call("POST", `/api/sites/${site.id}/sample-content`, { count: 4 });
    posts.push({ id: "mine2", title: "Hand-written", tags: ["gb-sample-topic"], status: "published" }); // shares the visible topic tag but NOT the internal tag: must survive
    const r = await (await call("DELETE", `/api/sites/${site.id}/sample-content`)).json(); expect(r).toEqual({ removed: 4 });
    expect(posts.map((p) => p.id).sort()).toEqual(["keep1", "mine2"]); expect(tags.map((t) => t.slug)).toEqual(["news"]);
    expect(await (await call("DELETE", `/api/sites/${site.id}/sample-content`)).json()).toEqual({ removed: 0 }); expect(posts.some((p) => p.id === "keep1")).toBe(true);
    expect((await call("POST", `/api/sites/${site.id}/sample-content`, { count: 2 })).status).toBe(201); // can be added again after removal
  });
  it("never deletes a user's own tag that merely shares our slug", async () => {
    const { call, site } = await boot(); tags.push({ id: "treal", slug: "gb-sample-topic", name: "My Real Topic" }); // same slug, different name
    await call("POST", `/api/sites/${site.id}/sample-content`, { count: 2 }); await call("DELETE", `/api/sites/${site.id}/sample-content`);
    expect(tags.some((t) => t.id === "treal")).toBe(true);
  });
  it("reports a partial failure honestly and can still be cleaned up", async () => {
    const { call, site } = await boot(); failAt = 3;
    const r = await call("POST", `/api/sites/${site.id}/sample-content`, { count: 6 }); expect(r.status).toBe(502); expect((await r.json()).error).toMatch(/Ghost exploded.*3 of 6.*Remove/);
    failAt = -1; expect(await (await call("DELETE", `/api/sites/${site.id}/sample-content`)).json()).toEqual({ removed: 3 }); expect(posts.map((p) => p.id)).toEqual(["keep1"]);
  });
  it("requires login and a known site; sample posts are generic and dated in the past", async () => {
    const { app, call } = await boot(); expect((await app.request("/api/sites/x/sample-content", { method: "DELETE" })).status).toBe(401);
    expect((await call("GET", "/api/sites/nope/sample-content")).status).toBe(404);
    const ps = samplePosts(12, Date.UTC(2026, 10, 1)); expect(new Set(ps.map((p) => p.title)).size).toBe(12); expect(ps.every((p) => new Date(p.published_at).getTime() < Date.UTC(2026, 10, 1))).toBe(true); expect(samplePosts(0).length).toBe(1);
  });
});

describe("account deletion", () => {
  it("wipes every table and asset file, ends the session, and returns the app to first-run state", async () => {
    const { call, app, dataDir } = await boot();
    const png = new Uint8Array(30); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const up = await app.request("/api/assets", { method: "POST", headers: { cookie: "x" }, body: png }); void up;
    await call("POST", "/api/themes", { name: "T" }); await call("PUT", "/api/ai/config", { provider: "custom", baseUrl: "http://127.0.0.1:1/v1", model: "m", apiKey: "k" });
    expect((await call("POST", "/api/account/delete", { password: "wrong password!!", confirm: "DELETE" })).status).toBe(403);
    expect((await call("POST", "/api/account/delete", { password: "correct horse battery", confirm: "delete" })).status).toBe(400); // typed confirmation is exact
    expect((await call("GET", "/api/themes")).status).toBe(200); // still intact after refusals
    const ok = await call("POST", "/api/account/delete", { password: "correct horse battery", confirm: "DELETE" }); expect(ok.status).toBe(200);
    expect((await call("GET", "/api/themes")).status).toBe(401);
    expect(await (await app.request("/api/auth/status")).json()).toEqual({ setupRequired: true });
    expect(readdirSync(join(dataDir, "assets"))).toEqual([]);
    const again = await app.request("/api/auth/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "newowner", password: "another long password" }) }); expect(again.status).toBe(200); // a fresh account can be created
    const cookie = again.headers.get("set-cookie")!.split(";")[0]; expect((await (await app.request("/api/themes", { headers: { cookie } })).json())).toEqual([]); // and starts empty
  });
  it("rate-limits password guessing on delete", async () => {
    const { call } = await boot();
    for (let i = 0; i < 5; i++) expect((await call("POST", "/api/account/delete", { password: "wrong password!!", confirm: "DELETE" })).status).toBe(403);
    expect((await call("POST", "/api/account/delete", { password: "correct horse battery", confirm: "DELETE" })).status).toBe(429);
  });
});
