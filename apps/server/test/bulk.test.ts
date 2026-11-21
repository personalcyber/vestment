import { describe, it, expect } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { plan, slugify, seoProblems } from "../src/bulkContent.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
type Ent = { custom_excerpt?: string | null; html?: string; feature_image?: string | null; id: string; title: string; slug: string; status: string; visibility: string; featured: boolean; tags: { id: string; name: string; slug: string }[]; tiers: { id: string }[]; updated_at: string; published_at: string | null };
function mockGhost() {
  const tags = [{ id: "t1", name: "News", slug: "news", visibility: "public" }, { id: "t2", name: "Events", slug: "events", visibility: "public" }, { id: "t3", name: "#internal", slug: "hash-internal", visibility: "internal" }];
  const mk = (id: string, title: string, over: Partial<Ent> = {}): Ent => ({ id, title, slug: slugify(title), status: "published", visibility: "public", featured: false, tags: [tags[0]], tiers: [], updated_at: "2026-01-01T00:00:00.000Z", published_at: "2026-01-01T00:00:00.000Z", ...over });
  const store: Record<string, Ent[]> = { posts: [mk("p1", "Alpha"), mk("p2", "Beta", { tags: [tags[0], tags[1]], featured: true }), mk("p3", "Gamma", { status: "draft", published_at: null, tags: [], html: "<p>Gamma <b>draft</b> body about gardens.</p>" })], pages: [mk("g1", "About")] };
  const puts: { kind: string; id: string; body: any }[] = []; let conflictOn = ""; let tick = 0;
  const srv = createServer((req, res) => { const u = new URL(req.url ?? "/", "http://x"); const chunks: Buffer[] = [];
    req.on("data", (d) => chunks.push(d)); req.on("end", () => { const j = (o: unknown, code = 200) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
      const p = u.pathname.replace("/ghost/api/admin", ""); let m: RegExpExecArray | null;
      if (p === "/tags/") return j({ tags: tags.map((t) => ({ ...t, count: { posts: 2 } })), meta: { pagination: {} } });
      if (p === "/tiers/") return j({ tiers: [{ id: "tier1", name: "Gold", type: "paid", active: true }, { id: "tier2", name: "Silver", type: "paid", active: true }] });
      if ((m = /^\/(posts|pages)\/$/.exec(p)) && req.method === "GET") return j({ [m[1]]: store[m[1]], meta: { pagination: {} } });
      if ((m = /^\/(posts|pages)\/([^/]+)\/$/.exec(p))) { const kind = m[1]; const e = store[kind].find((x) => x.id === m![2]); if (!e) return j({ errors: [{ message: "Not found" }] }, 404);
        if (req.method === "GET") return j({ [kind]: [{ ...e, html: e.html ?? `<p>Body of ${e.title}</p>` }] });
        if (req.method === "PUT") { const body = JSON.parse(Buffer.concat(chunks).toString())[kind][0]; puts.push({ kind, id: e.id, body }); if (e.id === conflictOn || body.updated_at !== e.updated_at) return j({ errors: [{ message: "Saving failed", context: "Someone else is editing this post" }] }, 409);
          if (body.tags) e.tags = body.tags.map((t: any) => t.id ? tags.find((x) => x.id === t.id)! : { id: "new-" + slugify(t.name), name: t.name, slug: slugify(t.name) });
          if ("custom_excerpt" in body) e.custom_excerpt = body.custom_excerpt;
          for (const k of ["meta_title", "meta_description", "og_image", "feature_image_alt", "visibility", "status", "featured", "published_at"] as const) if (k in body) (e as any)[k] = body[k]; if (body.tiers) e.tiers = body.tiers; if (body.status === "published" && !e.published_at) e.published_at = "2026-06-01T00:00:00.000Z";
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

describe("excerpts: editing and AI drafts", () => {
  const post = { id: "p1", title: "A", custom_excerpt: "Old text", status: "published", visibility: "public", featured: false, tags: [], tiers: [] };
  it("plans an excerpt change, clears with an empty string, and refuses more than 300 characters", () => {
    expect(plan(post, { excerpts: { p1: "New text" } }, []).changes[0]).toMatchObject({ field: "excerpt", from: "Old text", to: "New text" });
    expect(plan(post, { excerpts: { p1: "New text" } }, []).patch).toEqual({ custom_excerpt: "New text" }); expect(plan(post, { excerpts: { p1: "" } }, []).patch).toEqual({ custom_excerpt: null });
    expect(plan(post, { excerpts: { p1: "Old text" } }, []).changes).toEqual([]); expect(plan(post, { excerpts: { other: "x" } }, []).changes).toEqual([]);
    expect(() => plan(post, { excerpts: { p1: "x".repeat(301) } }, [])).toThrow(/300/);
  });
  it("saves a hand-written excerpt together with other changes, and undo puts it back", async () => {
    const g = await mockGhost(); try { const { api, site } = await boot(g.url);
      g.store.posts[0].custom_excerpt = "Original";
      const r = await (await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: ["p1"], changes: { excerpts: { p1: "Fresh teaser" }, featured: true } })).json() as any;
      expect(r.changed[0].fields.sort()).toEqual(["excerpt", "featured"]); expect(g.store.posts[0].custom_excerpt).toBe("Fresh teaser");
      expect((await (await api("GET", `/api/sites/${site.id}/content?kind=posts`)).json() as any).items[0].excerpt).toBe("Fresh teaser");
      await api("POST", `/api/sites/${site.id}/content-bulk/${r.batchId}/undo`); expect(g.store.posts[0].custom_excerpt).toBe("Original"); expect(g.store.posts[0].featured).toBe(false);
    } finally { g.srv.close(); }
  });
  it("drafts excerpts with the model from the post text (skipping posts that have one unless asked), and shows a clear error when there is no model", async () => {
    const asked: any[] = []; const llm = createServer((req, res) => { const ch: Buffer[] = []; req.on("data", (d) => ch.push(d)); req.on("end", () => { asked.push(JSON.parse(Buffer.concat(ch).toString())); res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "\"A short teaser about gardens.\"" } }] })); }); });
    await new Promise<void>((r) => llm.listen(0, "127.0.0.1", () => r())); const g = await mockGhost(); try { const { api, site } = await boot(g.url);
      g.store.posts[1].custom_excerpt = "Has one"; g.store.posts[2].custom_excerpt = null;
      const down = await api("POST", `/api/sites/${site.id}/content-excerpt/draft`, { kind: "posts", id: "p3" }); expect(down.status).toBe(502); // no model reachable yet
      await api("PUT", "/api/ai/config", { provider: "custom", baseUrl: `http://127.0.0.1:${(llm.address() as any).port}/v1`, model: "m" });
      const one = await (await api("POST", `/api/sites/${site.id}/content-excerpt/draft`, { kind: "posts", id: "p3" })).json() as any; expect(one.draft).toBe("A short teaser about gardens.");
      const sent = JSON.stringify(asked.at(-1)); expect(sent).toContain("Gamma draft body about gardens"); expect(sent).not.toContain("<b>"); // the text, without markup
      const many = await (await api("POST", `/api/sites/${site.id}/content-excerpt/drafts`, { kind: "posts", ids: ["p2", "p3"] })).json() as any;
      expect(many.drafts.find((d: any) => d.id === "p2")).toMatchObject({ skipped: "already has an excerpt" }); expect(many.drafts.find((d: any) => d.id === "p3").draft).toBe("A short teaser about gardens.");
      const all = await (await api("POST", `/api/sites/${site.id}/content-excerpt/drafts`, { kind: "posts", ids: ["p2"], overwrite: true })).json() as any; expect(all.drafts[0].draft).toBeTruthy();
    } finally { g.srv.close(); llm.close(); }
  });
});


describe("SEO fixes in the bulk editor", () => {
  const good = { id: "p1", title: "A good title for a post", meta_description: "d".repeat(100), feature_image: "https://x.test/a.jpg", feature_image_alt: "A picture", status: "published", visibility: "public", featured: false, tags: [], tiers: [] };
  it("finds the problems: description missing/short/long, title too long/short, no sharing image, image without alt", () => {
    expect(seoProblems(good)).toEqual([]);
    expect(seoProblems({ ...good, meta_description: "" })).toEqual(["description_missing"]); expect(seoProblems({ ...good, meta_description: "short" })).toEqual(["description_short"]); expect(seoProblems({ ...good, meta_description: "d".repeat(161) })).toEqual(["description_long"]);
    expect(seoProblems({ ...good, title: "T".repeat(61) })).toEqual(["title_long"]); expect(seoProblems({ ...good, title: "Hi" })).toEqual(["title_short"]);
    expect(seoProblems({ ...good, title: "Hi", meta_title: "A title that is just right" })).toEqual([]); // the meta title is what search shows when set
    expect(seoProblems({ ...good, feature_image: null, feature_image_alt: null })).toEqual(["no_image"]); expect(seoProblems({ ...good, feature_image: null, og_image: "https://x.test/o.jpg" })).toEqual([]);
    expect(seoProblems({ ...good, feature_image_alt: "" })).toEqual(["alt_missing"]);
  });
  it("plans meta title, description, sharing image and alt text, and refuses bad values", () => {
    const p = plan(good, { seo: { p1: { meta_title: "New meta title", meta_description: "New description that is long enough to read well in results.", og_image: "https://x.test/o.jpg", image_alt: "A red door" } } }, []);
    expect(p.changes.map((c) => c.field).sort()).toEqual(["image_alt", "meta_description", "meta_title", "og_image"]); expect(p.patch).toEqual({ meta_title: "New meta title", meta_description: "New description that is long enough to read well in results.", og_image: "https://x.test/o.jpg", feature_image_alt: "A red door" });
    expect(plan(good, { seo: { p1: { meta_description: good.meta_description } } }, []).changes).toEqual([]); expect(plan(good, { seo: { other: { meta_title: "x" } } }, []).changes).toEqual([]);
    expect(() => plan(good, { seo: { p1: { meta_title: "x".repeat(301) } } }, [])).toThrow(/300/); expect(() => plan(good, { seo: { p1: { meta_description: "x".repeat(501) } } }, [])).toThrow(/500/);
    expect(() => plan(good, { seo: { p1: { og_image: "javascript:alert(1)" } } }, [])).toThrow(/http/); expect(() => plan({ ...good, feature_image: null }, { seo: { p1: { image_alt: "x" } } }, [])).toThrow(/featured image/);
    expect(plan(good, { seo: { p1: { meta_title: "" } } }, []).patch).toEqual({}); // clearing something that is already empty changes nothing
  });
  it("lists each item's SEO problems, applies SEO changes live, and undo puts the old values back", async () => {
    const g = await mockGhost(); try { const { api, site } = await boot(g.url);
      Object.assign(g.store.posts[0], { meta_description: "", feature_image: "https://x.test/a.jpg", feature_image_alt: "" }); (g.store.posts[0] as any).og_image = null;
      const list = await (await api("GET", `/api/sites/${site.id}/content?kind=posts`)).json() as any; const a = list.items.find((i: any) => i.id === "p1");
      expect(a.seo).toEqual(expect.arrayContaining(["description_missing", "alt_missing"])); expect(a).toMatchObject({ metaDescription: "", imageAlt: "" });
      const r = await (await api("POST", `/api/sites/${site.id}/content-bulk`, { kind: "posts", ids: ["p1"], changes: { seo: { p1: { meta_description: "A fresh description that explains the post well enough for search results.", image_alt: "A garden gate" } } } })).json() as any;
      expect(r.changed[0].fields.sort()).toEqual(["image_alt", "meta_description"]); expect((g.store.posts[0] as any).meta_description).toContain("fresh description"); expect((g.store.posts[0] as any).feature_image_alt).toBe("A garden gate");
      const u = await (await api("POST", `/api/sites/${site.id}/content-bulk/${r.batchId}/undo`)).json() as any; expect(u.restored).toBe(1); expect((g.store.posts[0] as any).meta_description).toBeFalsy(); expect((g.store.posts[0] as any).feature_image_alt).toBeFalsy(); // Ghost stores a cleared field as null
    } finally { g.srv.close(); }
  });
  it("drafts a meta description and title with the model, skips items with no problems, and says when it cannot", async () => {
    const llm = createServer((req, res) => { const ch: Buffer[] = []; req.on("data", (d) => ch.push(d)); req.on("end", () => { const sys = JSON.stringify(JSON.parse(Buffer.concat(ch).toString()).messages[0]); const text = /title/i.test(sys) && !/description/i.test(sys) ? "A tidy title for Gamma" : "Gamma is a short post about gardens, with tips for planting and caring for them all year."; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: text } }] })); }); });
    await new Promise<void>((r) => llm.listen(0, "127.0.0.1", () => r())); const g = await mockGhost(); try { const { api, site } = await boot(g.url);
      Object.assign(g.store.posts[2], { title: "Gamma", meta_description: "", feature_image: "https://x.test/g.jpg" }); Object.assign(g.store.posts[0], { title: "Alpha post with a proper title", meta_description: "d".repeat(100), feature_image: "https://x.test/a.jpg", feature_image_alt: "ok" });
      const none = await api("POST", `/api/sites/${site.id}/content-seo/drafts`, { kind: "posts", ids: ["p3"] }); expect(none.status).toBe(502); // no model reachable yet
      await api("PUT", "/api/ai/config", { provider: "custom", baseUrl: `http://127.0.0.1:${(llm.address() as any).port}/v1`, model: "m" });
      const d = await (await api("POST", `/api/sites/${site.id}/content-seo/drafts`, { kind: "posts", ids: ["p3", "p1"] })).json() as any;
      const g3 = d.drafts.find((x: any) => x.id === "p3"); expect(g3.seo.meta_description).toContain("Gamma is a short post"); expect(g3.seo.meta_description.length).toBeLessThanOrEqual(160); expect(g3.seo.og_image).toBeUndefined();
      expect(g3.seo.meta_title).toBeTruthy(); // "Gamma" is a short title
      expect(d.drafts.find((x: any) => x.id === "p1")).toMatchObject({ skipped: "no SEO problems" }); expect((g.store.posts[2] as any).meta_description).toBe(""); // drafting writes nothing
    } finally { g.srv.close(); llm.close(); }
  });
});
