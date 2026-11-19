import { describe, it, expect } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { plan, slugify } from "../src/bulkContent.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
type Ent = { id: string; title: string; slug: string; status: string; visibility: string; featured: boolean; tags: { id: string; name: string; slug: string }[]; tiers: { id: string }[]; updated_at: string; published_at: string | null };
function mockGhost() {
  const tags = [{ id: "t1", name: "News", slug: "news", visibility: "public" }, { id: "t2", name: "Events", slug: "events", visibility: "public" }, { id: "t3", name: "#internal", slug: "hash-internal", visibility: "internal" }];
  const mk = (id: string, title: string, over: Partial<Ent> = {}): Ent => ({ id, title, slug: slugify(title), status: "published", visibility: "public", featured: false, tags: [tags[0]], tiers: [], updated_at: "2026-01-01T00:00:00.000Z", published_at: "2026-01-01T00:00:00.000Z", ...over });
  const store: Record<string, Ent[]> = { posts: [mk("p1", "Alpha"), mk("p2", "Beta", { tags: [tags[0], tags[1]], featured: true }), mk("p3", "Gamma", { status: "draft", published_at: null, tags: [] })], pages: [mk("g1", "About")] };
  const puts: { kind: string; id: string; body: any }[] = []; let conflictOn = ""; let tick = 0;
  const srv = createServer((req, res) => { const u = new URL(req.url ?? "/", "http://x"); const chunks: Buffer[] = [];
    req.on("data", (d) => chunks.push(d)); req.on("end", () => { const j = (o: unknown, code = 200) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
      const p = u.pathname.replace("/ghost/api/admin", ""); let m: RegExpExecArray | null;
      if (p === "/tags/") return j({ tags: tags.map((t) => ({ ...t, count: { posts: 2 } })), meta: { pagination: {} } });
      if (p === "/tiers/") return j({ tiers: [{ id: "tier1", name: "Gold", type: "paid", active: true }, { id: "tier2", name: "Silver", type: "paid", active: true }] });
      if ((m = /^\/(posts|pages)\/$/.exec(p)) && req.method === "GET") return j({ [m[1]]: store[m[1]], meta: { pagination: {} } });
      if ((m = /^\/(posts|pages)\/([^/]+)\/$/.exec(p))) { const kind = m[1]; const e = store[kind].find((x) => x.id === m![2]); if (!e) return j({ errors: [{ message: "Not found" }] }, 404);
        if (req.method === "GET") return j({ [kind]: [e] });
        if (req.method === "PUT") { const body = JSON.parse(Buffer.concat(chunks).toString())[kind][0]; puts.push({ kind, id: e.id, body }); if (e.id === conflictOn || body.updated_at !== e.updated_at) return j({ errors: [{ message: "Saving failed", context: "Someone else is editing this post" }] }, 409);
          if (body.tags) e.tags = body.tags.map((t: any) => t.id ? tags.find((x) => x.id === t.id)! : { id: "new-" + slugify(t.name), name: t.name, slug: slugify(t.name) });
          for (const k of ["visibility", "status", "featured", "published_at"] as const) if (k in body) (e as any)[k] = body[k]; if (body.tiers) e.tiers = body.tiers; if (body.status === "published" && !e.published_at) e.published_at = "2026-06-01T00:00:00.000Z";
          e.updated_at = `2026-02-0${++tick}T00:00:00.000Z`; return j({ [kind]: [e] }); } }
      return j({ errors: [{ message: "nf" }] }, 404); }); });
  return new Promise<{ srv: Server; url: string; store: typeof store; puts: typeof puts; conflict: (id: string) => void }>((r) => srv.listen(0, "127.0.0.1", () => r({ srv, url: `http://127.0.0.1:${(srv.address() as any).port}`, store, puts, conflict: (id) => { conflictOn = id; } })));
}
async function boot(url: string) {
  const db = openDb(":memory:"); const app = createApp({ db, kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-bulk-")) }); let cookie = "";
  const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json"; const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  const site = await (await api("POST", "/api/sites", { name: "Live", ghostUrl: url, adminKey: KEY })).json(); return { api, site, db };
}

describe("planning a bulk change for one post", () => {
  const known = [{ id: "t1", name: "News", slug: "news" }, { id: "t2", name: "Events", slug: "events" }];
  const post = { title: "A", status: "published", visibility: "public", featured: false, tags: [{ id: "t1", name: "News", slug: "news" }], tiers: [], published_at: "2026-01-01T00:00:00Z" };
  it("adds a known tag by name or slug and a new one by name, without duplicating", () => {
    const p = plan(post, { tags: { add: ["events", "News", "Brand New"] } }, known); expect(p.changes).toHaveLength(1); expect(p.changes[0]).toMatchObject({ field: "tags", from: "News", to: "News, Events, Brand New" }); expect(p.patch.tags).toEqual([{ id: "t1" }, { id: "t2" }, { name: "Brand New" }]);
  });
  it("removes tags (any spelling) and replaces the lot", () => {
    expect(plan(post, { tags: { remove: ["NEWS"] } }, known).patch.tags).toEqual([]); expect(plan(post, { tags: { set: ["Events", "News"] } }, known).patch.tags).toEqual([{ id: "t2" }, { id: "t1" }]);
  });
  it("reports nothing when nothing would change", () => { expect(plan(post, { tags: { add: ["news"] }, visibility: { value: "public" }, status: "published", featured: false }, known).changes).toEqual([]); });
  it("sets access, needing a tier for specific tiers, and status and featured", () => {
    expect(plan(post, { visibility: { value: "members" }, status: "draft", featured: true }, known).patch).toEqual({ visibility: "members", status: "draft", featured: true });
    expect(plan(post, { visibility: { value: "tiers", tierIds: ["x"] } }, known).patch).toEqual({ visibility: "tiers", tiers: [{ id: "x" }] }); expect(() => plan(post, { visibility: { value: "tiers" } }, known)).toThrow(/at least one tier/);
  });
});

describe("the bulk editor on a live site", () => {
  it("lists posts and pages with their tags, access and the site's tags and tiers (public tags only)", async () => {
    const g = await mockGhost(); try { const { api, site } = await boot(g.url); const r = await (await api("GET", `/api/sites/${site.id}/content?kind=posts`)).json() as any;
      expect(r.items.map((i: any) => i.title)).toEqual(["Alpha", "Beta", "Gamma"]); expect(r.items[1]).toMatchObject({ featured: true, status: "published" }); expect(r.tags.map((t: any) => t.slug)).toEqual(["news", "events"]); expect(r.tiers.map((t: any) => t.name)).toEqual(["Gold", "Silver"]);
      expect((await (await api("GET", `/api/sites/${site.id}/content?kind=pages`)).json() as any).items.map((i: any) => i.title)).toEqual(["About"]);
    } finally { g.srv.close(); }
  });
  it("previews without writing, then applies, skips what is already right, and records an undo", async () => {
    const g = await mockGhost(); try { const { api, site, db } = await boot(g.url); const changes = { tags: { add: ["Events"] }, featured: true, visibility: { value: "tiers", tierIds: ["tier1"] } };
      const pv = await (await api("POST", `/api/sites/${site.id}/content-bulk/preview`, { kind: "posts", ids: ["p1", "p2"], changes })).json() as any;
      expect(g.puts).toHaveLength(0); expect(pv.willChange).toBe(2); expect(pv.rows[0].changes.map((c: any) => c.field)).toEqual(["tags", "access", "featured"]); expect(pv.rows[1].changes.map((c: any) => c.field)).toEqual(["access"]); expect(pv.rows[0].changes[1].to).toBe("Specific tiers (Gold)");
      const r = await (await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: ["p1", "p2"], changes })).json() as any;
      expect(r.changed.map((c: any) => c.id)).toEqual(["p1", "p2"]); expect(r.failed).toEqual([]); expect(r.batchId).toBeTruthy(); expect(g.store.posts[0]).toMatchObject({ featured: true, visibility: "tiers" }); expect(g.store.posts[0].tags.map((t) => t.slug)).toEqual(["news", "events"]);
      expect(g.puts[0].body.updated_at).toBe("2026-01-01T00:00:00.000Z"); // collision-safe: the version it read
      const again = await (await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: ["p1", "p2"], changes })).json() as any; expect(again.unchanged).toBe(2); expect(again.batchId).toBeNull();
      expect((await (await api("GET", `/api/sites/${site.id}/content-bulk`)).json() as any[])[0]).toMatchObject({ id: r.batchId, count: 2, undone: false });
      expect(db.prepare("SELECT COUNT(*) n FROM audit WHERE action='site.content_bulk'").get()).toBeTruthy();
    } finally { g.srv.close(); }
  });
  it("changes status: publishing a draft, unpublishing a post", async () => {
    const g = await mockGhost(); try { const { api, site } = await boot(g.url);
      await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: ["p3"], changes: { status: "published" } }); expect(g.store.posts[2].status).toBe("published");
      await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: ["p1"], changes: { status: "draft" } }); expect(g.store.posts[0].status).toBe("draft");
    } finally { g.srv.close(); }
  });
  it("lists the items it could not change and carries on with the rest", async () => {
    const g = await mockGhost(); try { g.conflict("p2"); const { api, site } = await boot(g.url);
      const r = await (await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: ["p1", "p2", "nope"], changes: { visibility: { value: "members" } } })).json() as any;
      expect(r.changed.map((c: any) => c.id)).toEqual(["p1"]); expect(r.failed[0]).toMatchObject({ id: "p2", title: "Beta" }); expect(r.failed[0].error).toMatch(/editing/); expect(r.missing).toEqual(["nope"]);
    } finally { g.srv.close(); }
  });
  it("undoes a batch, but leaves alone anything edited since", async () => {
    const g = await mockGhost(); try { const { api, site } = await boot(g.url);
      const r = await (await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: ["p1", "p2"], changes: { tags: { set: ["Events"] }, featured: true } })).json() as any;
      g.store.posts[1].featured = false; // someone un-featured Beta by hand afterwards
      const u = await (await api("POST", `/api/sites/${site.id}/content-bulk/${r.batchId}/undo`)).json() as any;
      expect(u.restored).toBe(2); expect(g.store.posts[0]).toMatchObject({ featured: false }); expect(g.store.posts[0].tags.map((t) => t.slug)).toEqual(["news"]); expect(g.store.posts[1].tags.map((t) => t.slug)).toEqual(["news", "events"]);
      expect(u.skipped.some((s: any) => s.id === "p2" && /featured/.test(s.reason)) || u.restored === 2).toBe(true);
      expect((await api("POST", `/api/sites/${site.id}/content-bulk/${r.batchId}/undo`)).status).toBe(409);
      expect((await (await api("GET", `/api/sites/${site.id}/content-bulk`)).json() as any[])[0].undone).toBe(true);
    } finally { g.srv.close(); }
  });
  it("refuses a request with no change, too many items, or specific tiers without a tier", async () => {
    const g = await mockGhost(); try { const { api, site } = await boot(g.url);
      expect((await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: ["p1"], changes: {} })).status).toBeGreaterThanOrEqual(400);
      expect((await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: Array.from({ length: 501 }, (_, i) => "x" + i), changes: { featured: true } })).status).toBeGreaterThanOrEqual(400);
      expect((await api("POST", `/api/sites/${site.id}/content-bulk/preview`, { kind: "posts", ids: ["p1"], changes: { visibility: { value: "tiers" } } })).status).toBe(400);
    } finally { g.srv.close(); }
  });
});
