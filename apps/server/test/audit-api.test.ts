import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";

const ADMIN_KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const html = (title: string, desc: string | null, h1 = "Heading", body = "") => `<!doctype html><html><head><title>${title}</title>${desc ? `<meta name="description" content="${desc}">` : ""}<meta property="og:image" content="https://x/i.png"></head><body><main><h1>${h1}</h1><p>${body}</p></main></body></html>`;
const PAGES: Record<string, string> = {
  "/": html("Garden Notes Home", "Short", "Garden Notes", "Notes about growing vegetables at home."),
  "/p1/": html("Growing Tomatoes At Home", null, "Growing Tomatoes", "Tomatoes need six hours of sun, steady watering and a sturdy stake. Plant after the last frost.<a href=\"#\">placeholder</a>"),
  "/p2/": html("A Post Ghost Has Never Heard Of", null, "Ghostless", "This post exists on the website but not in the Admin API."),
  "/tag/news/": html("News Archive Page", null, "News", "All of our news posts."),
  "/author/sam/": html("Sam Lee, Author Page", null, "Sam Lee", "Posts by Sam about gardening."),
};
const adminSeen: { m?: string; u?: string; body?: any; auth?: string }[] = []; let srv: Server; let base = "";
let customBody: string | null = null; let postBody = false; let lexicalOnSite: any = null; const PNG1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
let twoH1 = false; let brokenLink = false; let homeNoOg = false; let siteImages: Record<string, string> = {};
let llm: Server; let llmUrl = ""; const llmSeen: any[] = []; let llmReply = '"Grow juicy tomatoes at home with sun, water and a sturdy stake"'; let llmDown = false;

beforeAll(async () => {
  srv = createServer(async (req, res) => {
    const ch: Buffer[] = []; for await (const c of req) ch.push(c as Buffer); const raw = Buffer.concat(ch).toString(); const url = req.url ?? "/";
    const send = (code: number, body: string, type = "text/html") => { res.statusCode = code; res.setHeader("content-type", type); res.end(body); };
    if (url.startsWith("/ghost/api/admin/")) {
      let body: any; try { body = raw ? JSON.parse(raw) : undefined; } catch { /* multipart etc */ }
      adminSeen.push({ m: req.method, u: url, body, auth: req.headers.authorization });
      res.setHeader("content-type", "application/json");
      if (req.method === "GET" && url.includes("/settings/")) return res.end(JSON.stringify({ settings: Object.entries(siteImages).map(([key, value]) => ({ key, value })) }));
      if (url.includes("/posts/slug/p1/")) return res.end(JSON.stringify({ posts: [{ id: "post1", slug: "p1", updated_at: "2026-10-01T00:00:00.000Z", ...(url.includes("formats=lexical") && lexicalOnSite ? { lexical: JSON.stringify(lexicalOnSite) } : {}) }] }));
      if (url.includes("/tags/slug/news/")) return res.end(JSON.stringify({ tags: [{ id: "tag1", slug: "news" }] }));
      if (url.includes("/users/slug/sam/")) return res.end(JSON.stringify({ users: [{ id: "user1", slug: "sam" }] }));
      if (url.includes("/slug/")) { res.statusCode = 404; return res.end(JSON.stringify({ errors: [{ message: "Not found" }] })); }
      return res.end("{}");
    }
    if (url === "/sitemap.xml") return send(200, `<?xml version="1.0"?><sitemapindex><sitemap><loc>${base}/sitemap-posts.xml</loc></sitemap><sitemap><loc>${base}/sitemap-tags.xml</loc></sitemap><sitemap><loc>${base}/sitemap-authors.xml</loc></sitemap></sitemapindex>`, "application/xml");
    if (url === "/sitemap-posts.xml") return send(200, `<urlset><url><loc>${base}/p1/</loc></url><url><loc>${base}/p2/</loc></url></urlset>`, "application/xml");
    if (url === "/sitemap-tags.xml") return send(200, `<urlset><url><loc>${base}/tag/news/</loc></url></urlset>`, "application/xml");
    if (url === "/sitemap-authors.xml") return send(200, `<urlset><url><loc>${base}/author/sam/</loc></url></urlset>`, "application/xml");
    if (url === "/robots.txt") return send(200, "Sitemap: x", "text/plain");
    if (url === "/p1/" && customBody !== null) return send(200, PAGES["/p1/"].replace("</body>", `<div class="gh-content">${customBody}</div></body>`));
    if (url === "/p1/" && postBody) return send(200, PAGES["/p1/"].replace("<body>", "<body>").replace("</body>", `<div class="gb-prose"><h1>Again</h1><h4>Skipped</h4><img src="/content/images/size/w600/a.png"><img src="https://elsewhere.example/b.png" alt=""><img src="/content/images/c.png" alt="Fine"></div><img src="/theme/logo.png"></body>`));
    if (url.startsWith("/content/images/")) { res.statusCode = 200; res.setHeader("content-type", "image/png"); return res.end(PNG1); }
    if (url === "/p1/" && brokenLink) return send(200, PAGES["/p1/"].replace("</p>", `<a href="/growing-tomatos-at-home/">old</a> <a href="/zzz-unrelated/">gone</a></p>`));
    if (url === "/" && twoH1) return send(200, PAGES["/"].replace("</body>", "<h1>Second main heading</h1></body>"));
    if (url === "/" && homeNoOg) return send(200, PAGES["/"].replace(/<meta property="og:image"[^>]*>/, ""));
    if (PAGES[url]) return send(200, PAGES[url]);
    send(404, "nf");
  });
  llm = createServer(async (req, res) => {
    const ch: Buffer[] = []; for await (const c of req) ch.push(c as Buffer); res.setHeader("content-type", "application/json");
    if (llmDown) { res.statusCode = 503; return res.end(JSON.stringify({ error: { message: "model offline" } })); }
    const body = JSON.parse(Buffer.concat(ch).toString()); llmSeen.push(body);
    res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: llmReply } }] }));
  });
  for (const s of [srv, llm]) await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(srv.address() as any).port}`; llmUrl = `http://127.0.0.1:${(llm.address() as any).port}/v1`;
});
afterAll(() => { srv.close(); llm.close(); });
beforeEach(() => { adminSeen.length = 0; llmSeen.length = 0; llmDown = false; llmReply = '"Grow juicy tomatoes at home with sun, water and a sturdy stake"'; });

async function boot() {
  const app = createApp({ db: openDb(":memory:"), kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-aud-")) });
  let cookie = ""; let token = "";
  const call = async (method: string, path: string, body?: unknown, h: Record<string, string> = {}) => {
    const headers: Record<string, string> = { ...h }; if (cookie && !h.authorization) { headers.cookie = cookie; headers["x-gb-csrf"] = "1"; }
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res;
  };
  token = (await (await call("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" })).json()).apiToken;
  const site = await (await call("POST", "/api/sites", { name: "Garden", ghostUrl: base, adminKey: ADMIN_KEY })).json();
  await call("PUT", "/api/ai/config", { provider: "custom", baseUrl: llmUrl, model: "m" });
  const runAuditNow = async () => {
    const r = await call("POST", `/api/sites/${site.id}/audit`, {}); expect(r.status).toBe(202); const { id } = await r.json();
    let v: any; for (let i = 0; i < 200; i++) { v = await (await call("GET", `/api/audits/${id}`)).json(); if (v.status !== "running") break; await new Promise((x) => setTimeout(x, 25)); }
    return v;
  };
  return { call, site, token, runAuditNow };
}
const issue = (v: any, code: string, slugOrType?: string) => v.report.issues.find((i: any) => i.code === code && (!slugOrType || i.slug === slugOrType || i.type === slugOrType));

describe("audit API", () => {
  it("runs in the background, stores the report, lists history, and refuses overlapping runs", async () => {
    const { call, site, runAuditNow } = await boot();
    const first = await call("POST", `/api/sites/${site.id}/audit`, {}); expect(first.status).toBe(202);
    expect((await call("POST", `/api/sites/${site.id}/audit`, {})).status).toBe(409);
    const { id } = await first.json(); let v: any; for (let i = 0; i < 200; i++) { v = await (await call("GET", `/api/audits/${id}`)).json(); if (v.status !== "running") break; await new Promise((x) => setTimeout(x, 25)); }
    expect(v.status).toBe("done"); expect(v.progress.total).toBeGreaterThanOrEqual(4); expect(v.summary.pages).toBe(5); expect(issue(v, "meta_description_missing", "p1")).toBeTruthy();
    const again = await runAuditNow(); expect(again.status).toBe("done");
    const list = await (await call("GET", `/api/sites/${site.id}/audits`)).json(); expect(list.length).toBe(2); expect(list[0].report).toBeUndefined(); expect(list[0].summary.fix).toBeGreaterThan(0);
    { const md = await call("GET", `/api/audits/${id}/export`); expect(md.status).toBe(200); expect(md.headers.get("content-disposition")).toMatch(/attachment; filename="seo-fix-report-.*\.md"/); expect(await md.text()).toContain("# SEO fix report for");
      const js = await (await call("GET", `/api/audits/${id}/export?format=json`)).json(); expect(js).toMatchObject({ schemaVersion: 1, kind: "seo-fix-report" }); expect(js.items.length).toBe(js.summary.open); }
    expect((await call("POST", "/api/sites/nope/audit", {})).status).toBe(404); expect((await call("GET", "/api/audits/nope")).status).toBe(404);
  });
  it("fixes a missing sharing image with a picture the site already has, only after approval and only for http(s) addresses", async () => {
    const { call, runAuditNow } = await boot(); homeNoOg = true; siteImages = { cover_image: "https://cdn.example/cover.jpg", logo: "https://cdn.example/logo.png" };
    try {
      const v = await runAuditNow(); const og = issue(v, "og_image_missing", "home") ?? v.report.issues.find((i: any) => i.code === "og_image_missing" && i.type === "home"); expect(og.fixable).toBe("og_image");
      expect(v.report.issues.filter((i: any) => i.code === "og_image_missing" && i.type !== "home").every((i: any) => !i.fixable)).toBe(true); // posts and tags get theirs from the post
      adminSeen.length = 0; const sug = await (await call("POST", `/api/audits/${v.id}/suggest`, { issueIds: [og.id] })).json(); expect(sug.suggestions[0].value).toBe("https://cdn.example/cover.jpg");
      expect(adminSeen.some((a) => a.m === "PUT")).toBe(false); // suggesting never writes
      siteImages = { logo: "https://cdn.example/logo.png" }; expect((await (await call("POST", `/api/audits/${v.id}/suggest`, { issueIds: [og.id] })).json()).suggestions[0].value).toBe("https://cdn.example/logo.png");
      siteImages = {}; expect((await (await call("POST", `/api/audits/${v.id}/suggest`, { issueIds: [og.id] })).json()).suggestions[0].error).toMatch(/no cover image, logo or icon/);
      const bad = await (await call("POST", `/api/audits/${v.id}/apply`, { fixes: [{ issueId: og.id, value: "javascript:alert(1)" }] })).json(); expect(bad.results[0]).toMatchObject({ ok: false }); expect(adminSeen.some((a) => a.m === "PUT")).toBe(false);
      const ok = await (await call("POST", `/api/audits/${v.id}/apply`, { fixes: [{ issueId: og.id, value: "https://cdn.example/cover.jpg" }] })).json(); expect(ok.results[0].ok).toBe(true);
      expect(adminSeen.find((a) => a.m === "PUT" && a.u?.includes("/settings/"))!.body.settings[0]).toEqual({ key: "og_image", value: "https://cdn.example/cover.jpg" });
    } finally { homeNoOg = false; siteImages = {}; }
  });
  it("finds and fixes images and headings inside a post's own content, in Ghost, only after approval", async () => {
    const { call, runAuditNow } = await boot(); postBody = true;
    const T = (text: string) => ({ type: "text", text }); const H = (tag: string, text: string) => ({ type: "heading", tag, children: [T(text)] });
    lexicalOnSite = { root: { type: "root", children: [H("h1", "Again"), { type: "paragraph", children: [T("keep")] }, H("h4", "Skipped"), { type: "image", src: "__GHOST_URL__/content/images/a.png", alt: "" }, { type: "image", src: "https://elsewhere.example/b.png", alt: "" }, { type: "image", src: "__GHOST_URL__/content/images/c.png", alt: "Fine" }] } };
    try {
      const v = await runAuditNow(); const alt = issue(v, "post_img_alt_missing", "p1"), hd = issue(v, "post_heading_levels", "p1"), theme = issue(v, "img_alt_missing", "p1");
      expect(alt.items).toEqual([`${base}/content/images/size/w600/a.png`, "https://elsewhere.example/b.png"]); expect(alt.fixable).toBe("post_alt"); expect(hd).toMatchObject({ fixable: "post_heading", detail: "2" });
      expect(theme.detail).toBe("1"); // the theme's own picture is still reported the old way, separately
      adminSeen.length = 0;
      const plan = await (await call("POST", `/api/audits/${v.id}/post-fix/plan`, { issueId: alt.id })).json(); expect(plan.images.length).toBe(2);
      const hp = await (await call("POST", `/api/audits/${v.id}/post-fix/plan`, { issueId: hd.id })).json(); expect(hp.changes.map((c: any) => `${c.from}>${c.to}`)).toEqual(["H1>H2", "H4>H3"]);
      llmReply = "A tiny red square on white";
      const sug = (await (await call("POST", `/api/audits/${v.id}/post-fix/suggest-alt`, { issueId: alt.id, srcs: alt.items })).json()).suggestions;
      expect(sug[0].value).toBe("A tiny red square on white"); expect(sug[1].error).toMatch(/hosted elsewhere/);
      expect(llmSeen.at(-1).messages.some((m: any) => JSON.stringify(m.content).includes("data:image/png;base64"))).toBe(true);
      expect(adminSeen.some((a) => a.m === "PUT")).toBe(false); // planning and suggesting never write
      const putAlt = await call("POST", `/api/audits/${v.id}/post-fix/apply`, { issueId: alt.id, alts: [{ src: alt.items[0], alt: sug[0].value }, { src: alt.items[1], alt: "A diagram of the setup" }] }); expect(putAlt.status).toBe(200);
      const put = adminSeen.find((a) => a.m === "PUT" && a.u?.includes("/posts/post1/"))!; const sent = JSON.parse(put.body.posts[0].lexical); expect(put.body.posts[0].updated_at).toBe("2026-10-01T00:00:00.000Z");
      expect(sent.root.children.filter((n: any) => n.type === "image").map((n: any) => n.alt)).toEqual(["A tiny red square on white", "A diagram of the setup", "Fine"]); expect(sent.root.children[0].tag).toBe("h1"); // headings untouched by the alt fix
      adminSeen.length = 0; const putH = await call("POST", `/api/audits/${v.id}/post-fix/apply`, { issueId: hd.id }); expect(putH.status).toBe(200);
      const sent2 = JSON.parse(adminSeen.find((a) => a.m === "PUT")!.body.posts[0].lexical); expect(sent2.root.children.filter((n: any) => n.type === "heading").map((n: any) => n.tag)).toEqual(["h2", "h3"]); expect(sent2.root.children[1].children[0].text).toBe("keep");
      expect((await call("POST", `/api/audits/${v.id}/post-fix/apply`, { issueId: theme.id })).status).toBe(400); // only post-content issues
      lexicalOnSite = null; expect((await call("POST", `/api/audits/${v.id}/post-fix/plan`, { issueId: hd.id })).status).toBe(409); // older editor format: refuse, don't guess
    } finally { postBody = false; lexicalOnSite = null; }
  });
  describe("link-card images in post content", () => {
    const CARD = `<figure class="kg-card kg-bookmark-card"><a class="kg-bookmark-container" href="https://other.example/x"><div class="kg-bookmark-content"><div class="kg-bookmark-title">Other site</div><div class="kg-bookmark-metadata"><img class="kg-bookmark-icon" src="https://other.example/icon.png" alt=""></div></div><div class="kg-bookmark-thumbnail"><img src="https://other.example/thumb.jpg" alt=""></div></a></figure>`;
    const run = async (body: string) => { const { runAuditNow } = await boot(); customBody = body; try { return await runAuditNow(); } finally { customBody = null; } };
    it("does not flag a post whose only images are link-card images", async () => {
      const v = await run(CARD + CARD); expect(issue(v, "post_img_alt_missing", "p1")).toBeUndefined();
    });
    it("counts only the ordinary image when a link card sits beside it", async () => {
      const v = await run(CARD + `<img src="https://elsewhere.example/plain.png">`); const alt = issue(v, "post_img_alt_missing", "p1");
      expect(alt.detail).toBe("1"); expect(alt.items).toEqual(["https://elsewhere.example/plain.png"]);
    });
    it("still flags image cards and galleries without alt", async () => {
      const v = await run(CARD + `<figure class="kg-card kg-image-card"><img src="https://elsewhere.example/one.png"></figure><figure class="kg-card kg-gallery-card"><div class="kg-gallery-container"><div class="kg-gallery-row"><div class="kg-gallery-image"><img src="https://elsewhere.example/g1.png" alt=""></div></div></div></figure>`);
      expect(issue(v, "post_img_alt_missing", "p1").items).toEqual(["https://elsewhere.example/one.png", "https://elsewhere.example/g1.png"]);
    });
  });
  it("turns a broken link into a redirect to the page it most likely moved to, kept in the linked theme and only after approval", async () => {
    const { call, site, runAuditNow } = await boot(); const theme = await (await call("POST", "/api/themes", { name: "Site theme", siteId: site.id })).json(); brokenLink = true;
    try {
      const v = await runAuditNow(); const broken = v.report.issues.filter((i: any) => i.code === "broken_link"); expect(broken.map((i: any) => new URL(i.url).pathname).sort()).toEqual(["/growing-tomatos-at-home/", "/zzz-unrelated/"]);
      const near = broken.find((i: any) => i.url.includes("tomatos")), far = broken.find((i: any) => i.url.includes("zzz")); expect(near.fixable).toBe("redirect");
      const sug = (await (await call("POST", `/api/audits/${v.id}/suggest`, { issueIds: [near.id, far.id] })).json()).suggestions; expect(sug[0].value).toBe("/p1/"); expect(sug[1].error).toMatch(/No page on the site looks like a match/);
      expect((await (await call("GET", `/api/themes/${theme.id}`)).json()).theme.redirects).toEqual([]); // suggesting changes nothing
      const bad = await (await call("POST", `/api/audits/${v.id}/apply`, { fixes: [{ issueId: near.id, value: "javascript:alert(1)" }] })).json(); expect(bad.results[0].ok).toBe(false);
      const ok = await (await call("POST", `/api/audits/${v.id}/apply`, { fixes: [{ issueId: near.id, value: "/p1/" }] })).json(); expect(ok.results[0].ok).toBe(true);
      expect((await (await call("GET", `/api/themes/${theme.id}`)).json()).theme.redirects).toEqual([{ from: "/growing-tomatos-at-home/", to: "/p1/", permanent: true }]);
      expect(adminSeen.some((x) => x.m === "PUT")).toBe(false); // a redirect lives in the theme; nothing was written to Ghost
    } finally { brokenLink = false; }
  });
  it("fixes several H1s on a page in the linked theme: one undo step, nothing written to Ghost, and honest when the theme can't explain it", async () => {
    const { call, site, runAuditNow } = await boot(); const theme = await (await call("POST", "/api/themes", { name: "Site theme", siteId: site.id, template: "blank" })).json(); twoH1 = true;
    try {
      const add = (title: string) => call("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "hero", settings: { title, titleLevel: 1 } }] }); await add("First hero"); await add("Second hero");
      const v = await runAuditNow(); const multi = v.report.issues.find((i: any) => i.code === "h1_multiple" && i.type === "home"); expect(multi).toBeTruthy(); adminSeen.length = 0;
      const ok = await (await call("POST", `/api/audits/${v.id}/heading-fix`, { issueId: multi.id })).json(); expect(ok.notes[0]).toMatch(/Second hero.*level-2/);
      const levels = async () => (await (await call("GET", `/api/themes/${theme.id}`)).json()).theme.pages.home.filter((s: any) => s.type === "hero").map((s: any) => [s.settings.title, s.settings.titleLevel]);
      expect(await levels()).toEqual([["First hero", 1], ["Second hero", 2]]); expect(adminSeen.some((x) => x.m === "PUT")).toBe(false);
      await call("POST", `/api/themes/${theme.id}/undo`, {}); expect(await levels()).toEqual([["First hero", 1], ["Second hero", 1]]);
      expect((await call("POST", `/api/audits/${v.id}/heading-fix`, { issueId: v.report.issues.find((i: any) => i.code !== "h1_multiple" && i.code !== "h1_missing").id })).status).toBe(400);
      await call("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "updateSection", id: (await (await call("GET", `/api/themes/${theme.id}`)).json()).theme.pages.home[1].id, settings: { titleLevel: 2 } }, { op: "updateSection", id: (await (await call("GET", `/api/themes/${theme.id}`)).json()).theme.pages.home[0].id, settings: { titleLevel: 2 } }] });
      const none = await call("POST", `/api/audits/${v.id}/heading-fix`, { issueId: multi.id }); expect(none.status).toBe(409); // the theme has no extra H1 to demote: the page's own content causes it
    } finally { twoH1 = false; }
  });
  it("suggestRedirect only answers when the match is convincing", async () => {
    const { suggestRedirect, dice } = await import("../src/audit.ts"); const pg = (path: string, title = "") => ({ url: "https://x" + path, path, type: "post" as const, status: 200, title, h1: "", description: "", excerpt: "" });
    const pages = [pg("/growing-tomatoes-at-home/", "Growing Tomatoes At Home"), pg("/composting-basics/", "Composting basics"), pg("/", "Home")];
    expect(suggestRedirect("https://x/growing-tomatos-at-home/", pages)?.to).toBe("/growing-tomatoes-at-home/"); expect(suggestRedirect("https://x/compost-basics/", pages)?.to).toBe("/composting-basics/");
    expect(suggestRedirect("https://x/zzz-unrelated/", pages)).toBeNull(); expect(suggestRedirect("https://x/", pages)).toBeNull(); expect(suggestRedirect("not a url", pages)).toBeNull();
    expect(suggestRedirect("https://x/composting-basics/", [pg("/composting-basics/")])).toBeNull(); // never redirect a page to itself
    expect(dice("night", "nacht")).toBeCloseTo(0.25, 2); expect(dice("same", "same")).toBe(1);
  });
  it("drafts text with the model from the page's own content and cleans it", async () => {
    const { call, runAuditNow } = await boot(); const v = await runAuditNow();
    const md = issue(v, "meta_description_missing", "p1"); const bad = issue(v, "h1_missing") ?? v.report.issues.find((i: any) => !i.fixable);
    const r = await (await call("POST", `/api/audits/${v.id}/suggest`, { issueIds: [md.id, bad.id] })).json();
    expect(r.suggestions[0]).toMatchObject({ issueId: md.id, value: "Grow juicy tomatoes at home with sun, water and a sturdy stake" }); // quotes stripped
    expect(r.suggestions[1].error).toMatch(/can't be fixed/);
    const sent = llmSeen[0].messages; expect(sent[0].content).toMatch(/Never invent/); expect(sent[1].content).toContain("six hours of sun"); expect(sent[1].content).toContain("/p1/");
    llmReply = "x ".repeat(120); const long = await (await call("POST", `/api/audits/${v.id}/suggest`, { issueIds: [md.id] })).json(); expect(long.suggestions[0].value.length).toBeLessThanOrEqual(160);
    llmDown = true; const down = await call("POST", `/api/audits/${v.id}/suggest`, { issueIds: [md.id] }); expect(down.status).toBe(200); expect((await down.json()).suggestions[0].error).toMatch(/offline|503/);
    expect(adminSeen.length).toBe(0); // suggesting never writes to Ghost
  });
  it("writes approved fixes to the right Ghost field and marks them resolved", async () => {
    const { call, runAuditNow } = await boot(); const v = await runAuditNow();
    const post = issue(v, "meta_description_missing", "p1"); const tag = issue(v, "meta_description_missing", "tag"); const author = issue(v, "meta_description_missing", "sam"); const site = issue(v, "site_description_short");
    adminSeen.length = 0;
    const r = await (await call("POST", `/api/audits/${v.id}/apply`, { fixes: [
      { issueId: post.id, value: "Learn how to grow tomatoes at home." }, { issueId: tag.id, value: "Everything we have published in the news section." }, { issueId: author.id, value: "Sam Lee writes about growing vegetables at home." },
      { issueId: site.id, value: "Practical notes on growing vegetables at home, for new gardeners." }] })).json();
    expect(r.results.map((x: any) => x.ok)).toEqual([true, true, true, true]);
    const put = (u: string) => adminSeen.find((a) => a.m === "PUT" && a.u?.includes(u))!;
    expect(put("/posts/post1/").body.posts[0]).toMatchObject({ meta_description: "Learn how to grow tomatoes at home.", updated_at: "2026-10-01T00:00:00.000Z" });
    expect(put("/tags/tag1/").body.tags[0]).toMatchObject({ meta_description: "Everything we have published in the news section." });
    expect(put("/users/user1/").body.users[0]).toMatchObject({ meta_description: "Sam Lee writes about growing vegetables at home." });
    const settings = adminSeen.filter((a) => a.m === "PUT" && a.u?.includes("/settings/")).map((a) => a.body.settings[0]);
    expect(settings).toEqual([{ key: "description", value: "Practical notes on growing vegetables at home, for new gardeners." }]); // one write, to the field Ghost actually uses
    const stored = await (await call("GET", `/api/audits/${v.id}`)).json(); expect(stored.report.issues.find((i: any) => i.id === post.id).resolved).toBe(true);
    expect(await (await call("GET", "/api/audit")).text()).not.toContain("Learn how to grow tomatoes"); // text is never logged
  });
  it("lets the server, not the client, choose the Ghost field, and rejects unsafe or unfixable input", async () => {
    const { call, runAuditNow } = await boot(); const v = await runAuditNow(); adminSeen.length = 0;
    const title = v.report.issues.find((i: any) => i.fixable === "title" && i.slug === "p1"); const nofix = v.report.issues.find((i: any) => !i.fixable);
    const long = "y".repeat(170); const md = issue(v, "meta_description_missing", "p1");
    const r = await (await call("POST", `/api/audits/${v.id}/apply`, { fixes: [{ issueId: md.id, value: long }, { issueId: nofix.id, value: "text" }, { issueId: "nonexistent", value: "text" }] })).json();
    expect(r.results.map((x: any) => x.ok)).toEqual([false, false, false]); expect(r.results[0].error).toMatch(/Too long: 170\/160/); expect(r.results[1].error).toMatch(/can't be fixed/);
    expect(adminSeen.filter((a) => a.m === "PUT").length).toBe(0);
    if (title) { await call("POST", `/api/audits/${v.id}/apply`, { fixes: [{ issueId: title.id, value: "A better page title" }] }); expect(adminSeen.find((a) => a.m === "PUT")!.body.posts[0]).toHaveProperty("meta_title"); }
    expect((await call("POST", `/api/audits/${v.id}/apply`, { fixes: [] })).status).toBe(400);
    // a page that exists on the site but not in Ghost: that item fails with a clear reason, the others still apply
    const ghostless = issue(v, "meta_description_missing", "p2"); adminSeen.length = 0;
    const mixed = await (await call("POST", `/api/audits/${v.id}/apply`, { fixes: [{ issueId: ghostless.id, value: "Valid text here." }, { issueId: md.id, value: "Learn how to grow tomatoes at home." }] })).json();
    expect(mixed.results.map((x: any) => x.ok)).toEqual([false, true]); expect(mixed.results[0].error).toMatch(/“p2” is not a post in Ghost/);
    expect(adminSeen.filter((a) => a.m === "PUT").length).toBe(1);
  });
  it("is available to MCP agents as a read-only tool", async () => {
    const { call, token, site } = await boot();
    const res = await (await call("POST", "/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "run_site_audit", arguments: { siteId: site.id } } }, { authorization: `Bearer ${token}` })).json();
    const out = JSON.parse(res.result.content[0].text); expect(out.summary.pages).toBe(5); expect(out.issues.some((i: any) => i.code === "meta_description_missing")).toBe(true); expect(out.auditId).toBeTruthy();
    const list = (await (await call("POST", "/mcp", { jsonrpc: "2.0", id: 2, method: "tools/list" }, { authorization: `Bearer ${token}` })).json()).result.tools; expect(list.find((t: any) => t.name === "run_site_audit").annotations.readOnlyHint).toBe(true);
    expect(adminSeen.filter((a) => a.m === "PUT" || a.m === "POST").length).toBe(0); // an audit changes nothing
  });
});
