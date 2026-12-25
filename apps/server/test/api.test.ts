import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { unzipSync } from "fflate";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { readManifest } from "@ghost-editor/core";

// ---- a mock Ghost Admin API that records what it receives ----
const received: { path: string; method: string; auth?: string; zipNames?: string[]; zip?: Uint8Array; body?: any; raw?: string }[] = [];
let liveNav: { label: string; url: string }[] = [{ label: "Real Nav", url: "http://x/real/" }];
let pagesOnSite: Record<string, { id: string; custom_template: string; status?: string; meta_title?: string; meta_description?: string }> = {}; let failPageCreate = false; let mock: Server; let mockUrl = ""; let failSettings = false; let routesOnSite: string | undefined; let failRoutes = false; let activeTheme = "source"; let failUpload = false; let uploadDelay = 0;
beforeAll(async () => {
  mock = createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const rec: any = { path: req.url, method: req.method, auth: req.headers.authorization };
    if (req.url?.includes("/themes/upload")) {
      // multipart: find the zip bytes (PK header) and list its entries
      const i = body.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
      const end = body.lastIndexOf(Buffer.from("\r\n--"));
      try { rec.zip = new Uint8Array(body.subarray(i, end)); rec.zipNames = Object.keys(unzipSync(rec.zip)); } catch { rec.zipNames = ["<unreadable>"]; }
    } else if (req.url?.includes("/redirects/upload")) { rec.raw = body.toString();
    } else if (body.length) { try { rec.body = JSON.parse(body.toString()); } catch { /* not json */ } }
    received.push(rec);
    res.setHeader("content-type", "application/json");
    if (req.url?.includes("/themes/upload")) { if (uploadDelay) await new Promise((r) => setTimeout(r, uploadDelay)); if (failUpload) { res.statusCode = 500; return res.end(JSON.stringify({ errors: [{ message: "upload broke" }] })); } }
    // like real Ghost: a PUT must carry a JSON body with a JSON Content-Type (this is what broke theme activation)
    if (req.method === "PUT" && !/^application\/json/i.test(String(req.headers["content-type"] ?? ""))) { res.statusCode = 400; return res.end(JSON.stringify({ errors: [{ message: "Request body must be JSON, sent with a Content-Type of application/json" }] })); }
    if (!req.headers.authorization?.startsWith("Ghost ")) { res.statusCode = 401; return res.end(JSON.stringify({ errors: [{ message: "Unauthorized" }] })); }
    if (req.method === "GET" && req.url?.includes("/posts/")) return res.end(JSON.stringify({ posts: [{ title: "Live Post From Ghost", slug: "live", url: "http://x/live/", excerpt: "Real excerpt", published_at: "2026-10-01T00:00:00.000Z", feature_image: null,
      html: `<p>Hello</p><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">x</a>`, primary_author: { name: "Real Author", slug: "ra", url: "http://x/author/ra/" }, primary_tag: { name: "Real Tag", slug: "rt", url: "http://x/tag/rt/", accent_color: "#112233" } }] }));
    if (req.url?.includes("/settings/routes/yaml")) {
      if (req.method === "GET") { if (routesOnSite === undefined) { res.statusCode = 404; return res.end(JSON.stringify({ errors: [{ message: "not found" }] })); } res.setHeader("content-type", "text/yaml"); return res.end(routesOnSite); }
      rec.raw = body.toString(); if (failRoutes) { res.statusCode = 422; return res.end(JSON.stringify({ errors: [{ message: "Invalid routes file", context: "line 3" }] })); } return res.end("{}");
    }
    const pg = /\/pages\/slug\/([^/]+)\//.exec(req.url ?? ""); if (pg) { const p = pagesOnSite[decodeURIComponent(pg[1])]; if (!p) { res.statusCode = 404; return res.end(JSON.stringify({ errors: [{ message: "Page not found" }] })); } return res.end(JSON.stringify({ pages: [{ id: p.id, slug: pg[1], updated_at: "2026-01-01T00:00:00.000Z", custom_template: p.custom_template, status: p.status ?? "published", meta_title: p.meta_title ?? null, meta_description: p.meta_description ?? null, html: "<p>Keep me</p>" }] })); }
    if (req.method === "POST" && req.url?.includes("/pages/") && failPageCreate) { res.statusCode = 500; return res.end(JSON.stringify({ errors: [{ message: "Page create failed" }] })); }
    if (req.method === "POST" && req.url?.includes("/pages/")) return res.end(JSON.stringify({ pages: [{ id: "newpage", slug: rec.body?.pages?.[0]?.slug }] }));
    if (req.method === "PUT" && /\/pages\/[^/]+\//.test(req.url ?? "")) return res.end(JSON.stringify({ pages: [{ id: "x" }] }));
    if (req.method === "PUT" && req.url?.includes("/custom_theme_settings/")) return res.end(JSON.stringify({ custom_theme_settings: [] }));
    if (req.method === "PUT" && req.url?.includes("/settings/")) { if (failSettings) { res.statusCode = 403; return res.end(JSON.stringify({ errors: [{ message: "Not permitted" }] })); } return res.end(JSON.stringify({ settings: [] })); }
    if (req.method === "GET" && req.url?.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "source", active: activeTheme === "source" }, { name: "casper", active: activeTheme === "casper" }, ...(activeTheme !== "source" && activeTheme !== "casper" ? [{ name: activeTheme, active: true }] : [])] }));
    if (req.url?.includes("/images/upload")) { rec.raw = body.toString("latin1"); return res.end(JSON.stringify({ images: [{ url: `${mockUrl}/content/images/uploaded.png` }] })); }
    if (req.url?.includes("/redirects/upload")) return res.end("{}");
    if (req.url?.includes("/settings/")) return res.end(JSON.stringify({ settings: [{ key: "title", value: "Real Site Title" }, { key: "logo", value: "https://cdn.example/real-logo.png" }, { key: "description", value: "A real description" }, { key: "accent_color", value: "#123456" }, { key: "twitter", value: "@real" }, { key: "navigation", value: JSON.stringify(liveNav) }] }));
    if (req.url?.includes("/posts/")) return res.end(JSON.stringify({ posts: [{ id: "p1", url: "http://x/p1/", status: rec.body?.posts?.[0]?.status }] }));
    if (req.url?.includes("/site/")) return res.end(JSON.stringify({ site: { title: "Mock Ghost", version: "5.0" } }));
    res.end(JSON.stringify({ themes: [{ name: "ok" }] }));
  });
  await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r));
  mockUrl = `http://127.0.0.1:${(mock.address() as any).port}`;
});
afterAll(() => { mock.close(); });

function setup(extra: { fetchIcs?: (url: string) => Promise<string> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gb-data-"));
  const kek = randomBytes(32);
  const db = openDb(":memory:");
  const app = createApp({ db, kek, dataDir: dir, autoDeployTickMs: 0, ...extra });
  let cookie = "";
  const req = async (method: string, path: string, body?: unknown, extra: Record<string, string> = {}) => {
    const headers: Record<string, string> = { ...extra };
    if (cookie) { headers.cookie = cookie; headers["x-gb-csrf"] = "1"; }
    if (body !== undefined && !(body instanceof Uint8Array)) headers["content-type"] = "application/json";
    const res = await app.request(path, { method, headers, body: (body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body)) as BodyInit | undefined });
    const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    return res;
  };
  return { req, app, db, kek, dir, getCookie: () => cookie, setCookie: (c: string) => { cookie = c; } };
}
const ADMIN_KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const PNG = (() => { const b = new Uint8Array(33); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, 64); new DataView(b.buffer).setUint32(20, 48); return b; })(); // a real (header-valid) PNG

describe("auth", () => {
  it("requires auth, sets up once, logs in, rate-limits", async () => {
    const { req } = setup();
    expect((await req("GET", "/api/themes")).status).toBe(401);
    expect(await (await req("GET", "/api/auth/status")).json()).toEqual({ setupRequired: true });
    expect((await req("POST", "/api/auth/setup", { username: "owner", password: "short" })).status).toBe(400);
    const s = await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    expect(s.status).toBe(200);
    const { apiToken } = await s.json(); expect(apiToken).toMatch(/^gbt_/);
    expect((await req("POST", "/api/auth/setup", { username: "x2x", password: "another long password" })).status).toBe(409);
    expect((await req("GET", "/api/themes")).status).toBe(200);
    const fresh = setup();
    await fresh.req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    fresh.setCookie("");
    for (let i = 0; i < 5; i++) expect((await fresh.req("POST", "/api/auth/login", { username: "owner", password: "wrong-password-1" })).status).toBe(401);
    expect((await fresh.req("POST", "/api/auth/login", { username: "owner", password: "correct horse battery" })).status).toBe(429);
  });
  it("cookie mutations need the CSRF header; bearer token works and rotates", async () => {
    const { req, app, getCookie, setCookie } = setup();
    const { apiToken } = await (await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" })).json();
    // a cookie-authenticated mutation WITHOUT the CSRF header is refused; a GET is fine
    const cookie = getCookie();
    const noHeader = await app.request("/api/themes", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ name: "x" }) });
    expect(noHeader.status).toBe(403);
    expect((await app.request("/api/themes", { headers: { cookie } })).status).toBe(200);
    setCookie("");
    const h = { authorization: `Bearer ${apiToken}` };
    expect((await req("GET", "/api/themes", undefined, h)).status).toBe(200);
    expect((await req("GET", "/api/themes", undefined, { authorization: "Bearer nope" })).status).toBe(401);
    const rot = await (await req("POST", "/api/token/rotate", {}, h)).json();
    expect((await req("GET", "/api/themes", undefined, h)).status).toBe(401); // old token dead
    expect((await req("GET", "/api/themes", undefined, { authorization: `Bearer ${rot.apiToken}` })).status).toBe(200);
  });
});

describe("secrets", () => {
  it("encrypts keys at rest and never returns them", async () => {
    const { req, db } = setup();
    await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const r = await req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY, staffToken: "staff-secret-token" });
    expect(r.status).toBe(201);
    const text = await r.text();
    expect(text).not.toContain(ADMIN_KEY.split(":")[1]); expect(text).not.toContain("staff-secret-token");
    const list = await (await req("GET", "/api/sites")).text();
    expect(list).not.toContain(ADMIN_KEY.split(":")[1]);
    const row = db.prepare("SELECT * FROM sites").get() as any;
    expect(row.admin_key_enc).toMatch(/^v1\./); expect(row.admin_key_enc).not.toContain(ADMIN_KEY.split(":")[1]);
    expect(JSON.stringify(row)).not.toContain("staff-secret-token");
    expect((await req("POST", "/api/sites", { name: "x", ghostUrl: mockUrl, adminKey: "not-a-key" })).status).toBe(400);
    // audit log has no secrets
    const audit = await (await req("GET", "/api/audit")).text();
    expect(audit).not.toContain(ADMIN_KEY.split(":")[1]);
  });
});

describe("theme editing", () => {
  it("applies commands atomically with undo/redo, versions and validation errors", async () => {
    const { req } = setup();
    await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await (await req("POST", "/api/themes", { name: "My Theme" })).json();
    const id = t.id; const hero = t.theme.pages.home[0];
    let r = await (await req("POST", `/api/themes/${id}/commands`, { commands: [{ op: "updateSection", id: hero.id, settings: { title: "Hello" } }] })).json();
    expect(r.theme.pages.home[0].settings.title).toBe("Hello"); expect(r.canUndo).toBe(true);
    // invalid command -> 400 and nothing applied (atomic)
    const bad = await req("POST", `/api/themes/${id}/commands`, { commands: [{ op: "updateSection", id: hero.id, settings: { title: "Never" } }, { op: "addSection", page: "post", type: "hero" }] });
    expect(bad.status).toBe(400);
    r = await (await req("GET", `/api/themes/${id}`)).json(); expect(r.theme.pages.home[0].settings.title).toBe("Hello");
    // zod validation: bad colour
    expect((await req("POST", `/api/themes/${id}/commands`, { commands: [{ op: "updateDesign", patch: { brand: "red" } }] })).status).toBe(400);
    // undo / redo
    r = await (await req("POST", `/api/themes/${id}/undo`, {})).json(); expect(r.theme.pages.home[0].settings.title).not.toBe("Hello"); expect(r.canRedo).toBe(true);
    r = await (await req("POST", `/api/themes/${id}/redo`, {})).json(); expect(r.theme.pages.home[0].settings.title).toBe("Hello");
    // version snapshot + restore
    const v = await (await req("POST", `/api/themes/${id}/versions`, { label: "good" })).json();
    await req("POST", `/api/themes/${id}/commands`, { commands: [{ op: "removeSection", page: "home", id: hero.id }] });
    r = await (await req("POST", `/api/themes/${id}/versions/${v.id}/restore`, {})).json();
    expect(r.theme.pages.home[0].id).toBe(hero.id);
  });
  it("renders a preview with editable markers and serves its assets", async () => {
    const { req } = setup();
    await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await (await req("POST", "/api/themes", { name: "P" })).json();
    for (const p of ["home", "posts", "post", "page", "tag", "author", "error"]) {
      const res = await req("GET", `/api/themes/${t.id}/preview/${p}`);
      expect(res.status, p).toBe(200);
      const html = await res.text();
      expect(html).toContain("data-gb-id"); expect(html).not.toContain("{{");
    }
    const css = await req("GET", `/api/themes/${t.id}/preview-assets/css/screen.css`);
    expect(css.headers.get("content-type")).toBe("text/css");
    expect(css.headers.get("cache-control")).toBe("private, no-store"); // a CDN must not keep an old stylesheet for a theme that is edited under the same URL
  });
  it("preview stylesheet URL carries a content hash that changes when the theme does", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await (await req("POST", "/api/themes", { name: "H" })).json();
    const href = async () => (await (await req("GET", `/api/themes/${t.id}/preview/home`)).text()).match(/preview-assets\/css\/screen\.css\?v=([a-z0-9]+)/)?.[1];
    const before = await href();
    expect(before).toBeTruthy();
    expect(await href()).toBe(before); // stable while nothing changes
    const r = await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "faq" }] });
    expect(r.status, await r.clone().text()).toBeLessThan(300);
    const after = await href();
    expect(after).toBeTruthy(); expect(after).not.toBe(before);
  });
});

describe("section pictures for the Add section picker", () => {
  it("draws one section on the theme's own styles, without scripts, header or footer, and refuses unknown or global sections", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await (await req("POST", "/api/themes", { name: "Pics" })).json();
    const r = await req("GET", `/api/themes/${t.id}/section-preview/faq?page=home`); expect(r.status).toBe(200);
    const html = await r.text(); expect(html).toContain("gb-s-faq"); expect(html).toContain("display:none!important"); expect(html).not.toMatch(/<script\b(?![^>]*(?:ld\+json|js\/main\.js))/);
    expect(html).not.toContain("gb-s-hero"); expect(html).not.toContain("gb-s-cta"); // the page's own sections are not in the picture
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    for (const [type, status] of [["nope", 404], ["header", 404], ["footer", 404]] as const) expect((await req("GET", `/api/themes/${t.id}/section-preview/${type}`)).status, type).toBe(status);
    expect(await (await req("GET", `/api/themes/${t.id}/section-preview/post-header?page=home`)).text()).toContain("gb-s-post-header"); // a post-only section is drawn on a post page whatever page was asked for
    expect((await req("GET", `/api/themes/nope/section-preview/faq`)).status).toBe(404);
  });
});

describe("section browser previews", () => {
  it("draw a section with its own styles and scripts, not the theme's stored CSS", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await (await req("POST", "/api/themes", { name: "Prev" })).json();
    const r = await req("GET", `/api/themes/${t.id}/section-preview/stats?page=home`); const html = await r.text();
    expect(r.status).toBe(200); expect(html).toMatch(/<style>[^<]*\.gb-stat/); // the stats section's CSS is inlined (the starter theme has no stats section to supply it)
    expect(html).not.toMatch(/<link[^>]*screen\.css/); expect(html).toContain("js/main.js"); // only the theme's own script stays
    expect(r.headers.get("content-security-policy")).toMatch(/script-src 'self'/);
    expect((await req("GET", `/api/themes/${t.id}/section-preview/nope`)).status).toBe(404);
  });
});

describe("editing a connected site", () => {
  it("replaces the admin key, adds and removes a staff token, and never returns the secrets", async () => {
    const { req } = setup();
    await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await req("POST", "/api/sites", { name: "Edit me", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    expect(site).toMatchObject({ hasAdminKey: true, hasStaffToken: false });
    const withStaff = await (await req("PATCH", `/api/sites/${site.id}`, { staffToken: "abc123:def456" })).json();
    expect(withStaff).toMatchObject({ hasStaffToken: true }); expect(JSON.stringify(withStaff)).not.toContain("def456");
    expect((await (await req("GET", "/api/sites")).json())[0]).toMatchObject({ hasStaffToken: true, hasAdminKey: true });
    expect((await (await req("PATCH", `/api/sites/${site.id}`, { name: "Renamed" })).json())).toMatchObject({ name: "Renamed", hasStaffToken: true }); // untouched
    expect((await (await req("PATCH", `/api/sites/${site.id}`, { staffToken: "" })).json())).toMatchObject({ hasStaffToken: false });
    expect((await req("PATCH", `/api/sites/${site.id}`, { adminKey: "not a key" })).status).toBe(400);
    expect((await req("PATCH", `/api/sites/${site.id}`, { adminKey: "0123abcd:4567ef01" })).status).toBe(200);
  });
});

describe("live Ghost data in the preview", () => {
  it("renders the site's real posts, menu and title; sanitizes post HTML; falls back to samples", async () => {
    const { req } = setup();
    await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await req("POST", "/api/sites", { name: "Live", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    const t = await (await req("POST", "/api/themes", { name: "L", siteId: site.id })).json();
    expect(await (await req("POST", "/api/sites/" + site.id + "/preview-data", {})).status).toBe(404); // GET-only route
    expect(await (await req("GET", `/api/sites/${site.id}/preview-data`)).json()).toMatchObject({ posts: 1, title: "Real Site Title", navigation: 1 });
    const home = await (await req("GET", `/api/themes/${t.id}/preview/home?data=site`)).text();
    expect(home).toContain("Live Post From Ghost"); expect(home).toContain("Real Site Title"); expect(home).toContain("Real Nav");
    expect(home).not.toContain("Welcome to the new site"); // sample content is gone
    const post = await (await req("GET", `/api/themes/${t.id}/preview/post?data=site`)).text();
    expect(post).toContain("<p>Hello</p>"); expect(post).not.toMatch(/<script>alert|onerror|javascript:alert/);
    const sample = await (await req("GET", `/api/themes/${t.id}/preview/home`)).text();
    expect(sample).toContain("Welcome to the new site");
    expect((await req("GET", `/api/themes/${t.id}/preview/home`)).headers.get("content-security-policy")).toMatch(/img-src[^;]*\bhttp:/); // a plain-http Ghost (dev, LAN) still shows its images
    expect(sample).toContain("https://cdn.example/real-logo.png"); // sample mode still wears the linked site's logo
    // unreachable site -> falls back to samples instead of failing the preview
    const dead = await (await req("POST", "/api/sites", { name: "Dead", ghostUrl: "http://127.0.0.1:1", adminKey: ADMIN_KEY })).json();
    const fb = await req("GET", `/api/themes/${t.id}/preview/home?data=site&siteId=${dead.id}`);
    expect(fb.status).toBe(200); expect(await fb.text()).toContain("Welcome to the new site");
    expect((await req("GET", `/api/sites/${dead.id}/preview-data`)).status).toBe(502);
  });
});

describe("deploy safety + pipeline", () => {
  const boot = async () => {
    const x = setup(); await x.req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await x.req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    const t = await (await x.req("POST", "/api/themes", { name: "Safe", siteId: site.id })).json();
    return { ...x, site, t };
  };
  it("asks before replacing the live theme (409), proceeds when confirmed", async () => {
    const { req, t } = await boot(); received.length = 0;
    const r = await req("POST", `/api/themes/${t.id}/deploy`, {});
    expect(r.status).toBe(409); const j = await r.json(); expect(j).toMatchObject({ code: "live_theme", liveTheme: "source" });
    expect(received.some((x) => x.path?.includes("/themes/upload"))).toBe(false); // nothing was uploaded
    expect((await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true })).status).toBe(200);
    // upload-only deploys never need confirmation
    expect((await req("POST", `/api/themes/${t.id}/deploy`, { activate: false })).status).toBe(200);
  });
  it("pushes the managed menu and redirects, and skips them when absent", async () => {
    const { req, t } = await boot();
    await req("POST", `/api/themes/${t.id}/commands`, { commands: [
      { op: "setMenu", navigation: [{ label: "Docs", url: "docs.example.com" }], secondary: [{ label: "Privacy", url: "/privacy/" }] },
      { op: "setRedirects", redirects: [{ from: "/old.page/", to: "/new/", permanent: true }] }] });
    received.length = 0;
    const d = await (await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true })).json();
    expect(d.status).toBe("done"); expect(d.steps.filter((s: any) => ["menu", "redirects"].includes(s.name)).map((s: any) => s.status)).toEqual(["done", "done"]);
    const nav = received.find((r) => r.method === "PUT" && r.body?.settings?.some((x: any) => x.key === "navigation"))!;
    expect(JSON.parse(nav.body.settings.find((x: any) => x.key === "navigation").value)).toEqual([{ label: "Docs", url: "https://docs.example.com" }]);
    const rd = JSON.parse(received.find((r) => r.path?.includes("/redirects/upload"))!.raw!.split("\r\n").find((l) => l.startsWith("["))!);
    expect(rd[0]).toMatchObject({ to: "/new/", permanent: true }); expect(new RegExp(rd[0].from).test("/old.page")).toBe(true);
  });
  it("soft-fails optional steps without failing the deploy", async () => {
    const { req, t } = await boot(); failSettings = true;
    try {
      const d = await (await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true })).json();
      expect(d.status).toBe("done_with_warnings"); expect(d.steps.find((s: any) => s.name === "settings")).toMatchObject({ status: "failed" });
      expect(d.steps.find((s: any) => s.name === "activating").status).toBe("done"); // theme still went live
    } finally { failSettings = false; }
  });
  it("runs in the background with wait:false, is pollable, and blocks a concurrent deploy", async () => {
    const { req, t } = await boot();
    const r = await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true, wait: false });
    expect(r.status).toBe(202); const { id } = await r.json();
    const second = await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true, wait: false });
    expect([200, 202, 409]).toContain(second.status); // 409 while the first is still running
    let v: any; for (let i = 0; i < 100; i++) { v = await (await req("GET", `/api/deploys/${id}`)).json(); if (v.status !== "running") break; await new Promise((r) => setTimeout(r, 50)); }
    expect(v.status).toBe("done"); expect(v.steps.every((s: any) => s.status !== "pending" && s.status !== "running")).toBe(true);
  });
});

describe("ghost settings + dashboard", () => {
  it("reads and writes site settings, validates input, never logs values", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await req("POST", "/api/sites", { name: "S", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    expect(await (await req("GET", `/api/sites/${site.id}/ghost-settings`)).json()).toMatchObject({ title: "Real Site Title", description: "A real description", accent_color: "#123456", twitter: "@real", codeinjection_head: "" });
    for (const bad of [{ accent_color: "red" }, { twitter: "https://x.com/me" }, { facebook: "https://facebook.com/x" }, { title: "x".repeat(151) }, {}])
      expect((await req("PUT", `/api/sites/${site.id}/ghost-settings`, bad)).status, JSON.stringify(bad)).toBe(400);
    received.length = 0;
    const ok = await req("PUT", `/api/sites/${site.id}/ghost-settings`, { title: "New title", codeinjection_head: "<script>SECRET_TRACKER_ID</script>" });
    expect(ok.status).toBe(200);
    const put = received.find((r) => r.method === "PUT" && r.path?.includes("/settings/"))!;
    expect(put.body.settings.map((x: any) => x.key).sort()).toEqual(["codeinjection_head", "title"]); // only what was sent
    expect(await (await req("GET", "/api/audit")).text()).not.toContain("SECRET_TRACKER_ID");
  });
  it("lists which theme is live on which site, favorites and last deploy", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    const a = await (await req("POST", "/api/themes", { name: "Alpha", siteId: site.id })).json();
    const b = await (await req("POST", "/api/themes", { name: "Beta", siteId: site.id })).json();
    const list = async () => (await (await req("GET", "/api/themes")).json()) as any[];
    expect((await list()).every((t) => t.liveOn.length === 0 && t.lastDeploy === null && t.favorite === false)).toBe(true);
    await req("POST", `/api/themes/${a.id}/deploy`, { confirmReplace: true });
    let l = await list(); expect(l.find((t) => t.name === "Alpha")!.liveOn).toEqual([{ id: site.id, name: "Blog" }]); expect(l.find((t) => t.name === "Alpha")!.lastDeploy.status).toBe("done");
    await new Promise((r) => setTimeout(r, 5));
    await req("POST", `/api/themes/${b.id}/deploy`, { confirmReplace: true });
    l = await list(); expect(l.find((t) => t.name === "Beta")!.liveOn.length).toBe(1); expect(l.find((t) => t.name === "Alpha")!.liveOn.length).toBe(0); // Beta replaced Alpha
    await req("POST", `/api/themes/${a.id}/deploy`, { activate: false }); // upload-only must not claim "live"
    expect((await list()).find((t) => t.name === "Beta")!.liveOn.length).toBe(1);
    await req("PATCH", `/api/themes/${a.id}`, { favorite: true });
    expect((await list()).find((t) => t.name === "Alpha")!.favorite).toBe(true);
    expect((await req("PATCH", `/api/themes/${a.id}`, { favorite: "yes" })).status).toBe(400);
  });
});

describe("templates", () => {
  it("lists starters, previews them, and creates themes from them", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const list = await (await req("GET", "/api/templates")).json();
    expect(list[0].id).toBe("blank"); expect(list.map((t: any) => t.id)).toEqual(expect.arrayContaining(["starter", "newsletter", "magazine", "blog", "saas", "portfolio", "membership", "social-club"]));
    const prev = await req("GET", "/api/templates/saas/preview/home"); expect(prev.status).toBe(200);
    const html = await prev.text(); expect(html).toContain("The faster way to run your business"); expect(html).not.toContain("{{");
    expect(prev.headers.get("content-security-policy")).not.toContain("script-src"); // no scripts at all in thumbnails
    expect(html).not.toMatch(/<script\b(?![^>]*ld\+json)/); // ...and none in the markup either
    expect((await req("GET", "/api/templates/saas/preview-assets/css/screen.css")).headers.get("content-type")).toBe("text/css");
    expect((await req("GET", "/api/templates/saas/preview-assets/css/screen.css")).headers.get("cache-control")).toBe("private, no-store");
    expect((await req("GET", "/api/templates/nope/preview/home")).status).toBe(404);
    expect((await req("GET", "/api/templates/saas/preview/nope")).status).toBe(404);
    const blank = await (await req("POST", "/api/themes", { name: "Mine", template: "blank" })).json();
    expect(blank.theme.pages.home).toEqual([]);
    const saas = await (await req("POST", "/api/themes", { name: "Product", template: "saas" })).json();
    expect(saas.theme.design.brand).toBe("#4f46e5"); expect(saas.theme.pages.home.length).toBeGreaterThan(5);
    const def = await (await req("POST", "/api/themes", { name: "Default" })).json(); expect(def.theme.pages.home[0].type).toBe("hero");
    expect((await req("POST", "/api/themes", { name: "Bad", template: "nope" })).status).toBe(400);
    // a templated theme is a normal editable theme: edit, validate, export
    const home = saas.theme.pages.home[0];
    const e = await (await req("POST", `/api/themes/${saas.id}/commands`, { commands: [{ op: "updateSection", id: home.id, settings: { title: "Edited headline" } }] })).json();
    expect(e.theme.pages.home[0].settings.title).toBe("Edited headline");
    expect((await req("GET", `/api/themes/${saas.id}/export.zip`)).status).toBe(200);
    expect((await req("GET", `/api/themes/${blank.id}/export.zip`)).status).toBe(200);
  });
});

describe("ghost images", () => {
  const pngBytes = (w: number, h: number) => { const b = new Uint8Array(40); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
  it("uploads icon/logo/cover to Ghost and saves the setting; validates the file first", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await req("POST", "/api/sites", { name: "S", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json(); const u = (k: string) => `/api/sites/${site.id}/ghost-images/${k}`;
    received.length = 0;
    const ok = await req("POST", u("icon"), pngBytes(512, 512) as any); expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ url: `${mockUrl}/content/images/uploaded.png`, width: 512, warnings: [] });
    expect(received.find((r) => r.path?.includes("/images/upload"))!.raw).toContain('name="purpose"'); // icon purpose sent to Ghost
    expect(received.find((r) => r.method === "PUT" && r.path?.includes("/settings/"))!.body.settings[0]).toMatchObject({ key: "icon", value: `${mockUrl}/content/images/uploaded.png` });
    expect((await (await req("POST", u("icon"), pngBytes(256, 256) as any)).json()).warnings[0]).toMatch(/at least 512/);
    expect((await req("POST", u("icon"), pngBytes(512, 300) as any)).status).toBe(400); // not square
    expect((await req("POST", u("icon"), pngBytes(40, 40) as any)).status).toBe(400); // too small
    expect((await req("POST", u("icon"), new TextEncoder().encode("<svg onload=alert(1)>") as any)).status).toBe(415);
    expect((await req("POST", u("icon"), new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0, 3, 0, 0]) as any)).status).toBe(415); // JPEG with no readable size
    received.length = 0;
    expect((await req("POST", u("logo"), pngBytes(900, 200) as any)).status).toBe(200); expect((await req("POST", u("cover"), pngBytes(2000, 800) as any)).status).toBe(200);
    expect(received.filter((r) => r.method === "PUT").map((r) => r.body.settings[0].key)).toEqual(["logo", "cover_image"]);
    expect((await req("POST", u("favicon"), pngBytes(512, 512) as any)).status).toBe(404);
    expect((await req("POST", u("logo"), new Uint8Array(0) as any)).status).toBe(400); expect((await req("POST", u("logo"), new Uint8Array(5 * 1024 * 1024 + 1) as any)).status).toBe(413);
    received.length = 0; expect((await req("DELETE", u("cover"))).status).toBe(200);
    expect(received.find((r) => r.method === "PUT")!.body.settings[0]).toEqual({ key: "cover_image", value: "" });
    expect((await (await req("GET", `/api/sites/${site.id}/ghost-settings`)).json())).toHaveProperty("cover_image");
  });
});

describe("blog page search title (seo.blogPageMeta)", () => {
  const T = "A blog title that is long enough", D = "Essays, news and updates from the site: read the latest posts and browse the whole archive here.";
  const boot3 = async () => { const x = setup(); await x.req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await x.req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json(); const t = await (await x.req("POST", "/api/themes", { name: "Blog meta", siteId: site.id })).json();
    const on = (patch: object = {}) => x.req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "updateDesign", patch: { seo: { blogPageMeta: true, blogMetaTitle: T, blogMetaDescription: D, ...patch } } }] });
    const deploy = async (o: object) => (await (await x.req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true, ...o })).json()) as any; return { ...x, site, t, on, deploy }; };
  const step = (d: any, n: string) => d.steps.find((s: any) => s.name === n);
  it("creates the blog page before uploading routes that bind to it", async () => {
    const { on, deploy } = await boot3(); await on(); pagesOnSite = {}; received.length = 0;
    const d = await deploy({ applyRoutes: true }); expect(step(d, "routes")).toMatchObject({ status: "done" }); expect(step(d, "routes").note).toMatch(/Created the published/);
    const iPage = received.findIndex((r) => r.method === "POST" && r.path?.includes("/pages/")), iRoutes = received.findIndex((r) => r.method === "POST" && r.path?.includes("/settings/routes/yaml"));
    expect(iPage).toBeGreaterThan(-1); expect(iRoutes).toBeGreaterThan(iPage);
    expect(received[iPage].body.pages[0]).toMatchObject({ slug: "blog", status: "published", meta_title: T, meta_description: D }); expect(received[iRoutes].raw).toContain("data: page.blog");
  });
  it("on an existing page changes only the meta fields, never with an empty value, and never the body", async () => {
    const { on, deploy } = await boot3(); await on({ blogMetaTitle: "", blogMetaDescription: D }); pagesOnSite = { blog: { id: "blog1", custom_template: "", meta_title: "Keep this title", meta_description: "old" } }; received.length = 0;
    const d = await deploy({ applyRoutes: true }); expect(step(d, "routes").status).toBe("done");
    const put = received.find((r) => r.method === "PUT" && r.path?.includes("/pages/blog1/"))!; const sent = put.body.pages[0];
    expect(Object.keys(sent).sort()).toEqual(["meta_description", "updated_at"]); expect(sent.meta_description).toBe(D); expect(received.some((r) => r.method === "POST" && r.path?.includes("/pages/"))).toBe(false); pagesOnSite = {};
  });
  it("publishes a draft blog page, and skips the routes upload when the page step fails", async () => {
    const { on, deploy } = await boot3(); await on(); pagesOnSite = { blog: { id: "blog1", custom_template: "", status: "draft" } }; received.length = 0;
    await deploy({ applyRoutes: true }); expect(received.find((r) => r.method === "PUT" && r.path?.includes("/pages/blog1/"))!.body.pages[0].status).toBe("published");
    pagesOnSite = {}; failPageCreate = true; received.length = 0;
    try { const d = await deploy({ applyRoutes: true }); expect(step(d, "routes")).toMatchObject({ status: "failed" }); expect(received.some((r) => r.method === "POST" && r.path?.includes("/settings/routes/yaml"))).toBe(false); expect(d.status).toBe("done_with_warnings"); } finally { failPageCreate = false; }
  });
  it("warns when the setting is on but routes are not applied, and leaves routes unchanged when off", async () => {
    const { on, deploy, t, req } = await boot3(); await on(); routesOnSite = undefined; pagesOnSite = {}; received.length = 0;
    const d = await deploy({}); expect(step(d, "building").note).toMatch(/\/blog\/ search title.*will not change until routes are applied/); expect(received.some((r) => r.path?.includes("/pages/") && r.method !== "GET")).toBe(false);
    await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "updateDesign", patch: { seo: { blogPageMeta: false } } }] });
    received.length = 0; const off = await deploy({ applyRoutes: true }); expect(step(off, "building").note ?? "").not.toMatch(/search title/);
    expect(received.find((r) => r.method === "POST" && r.path?.includes("/settings/routes/yaml"))!.raw).not.toContain("page.blog");
  });
  it("the MCP tools read and set the page, check the lengths, and updateDesign keeps the other seo settings", async () => {
    const { req, site, t, on } = await boot3(); pagesOnSite = { blog: { id: "blog1", custom_template: "", meta_title: "Existing title here" } }; routesOnSite = "routes:\ncollections:\n  /blog/:\n    data: page.blog\n";
    const got = await (await req("POST", "/api/v1/tools/get_blog_page_meta", { siteId: site.id })).json() as any; expect(got.result).toMatchObject({ exists: true, published: true, title: "Existing title here", description: "", routesBound: true });
    expect((await req("POST", "/api/v1/tools/set_blog_page_meta", { siteId: site.id, title: "short" })).status).toBe(400); expect((await req("POST", "/api/v1/tools/set_blog_page_meta", { siteId: site.id })).status).toBe(400);
    received.length = 0; const set = await req("POST", "/api/v1/tools/set_blog_page_meta", { siteId: site.id, description: D }); expect(set.status).toBe(200);
    expect(Object.keys(received.find((r) => r.method === "PUT" && r.path?.includes("/pages/blog1/"))!.body.pages[0]).sort()).toEqual(["meta_description", "updated_at"]); routesOnSite = undefined; pagesOnSite = {};
    await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "updateDesign", patch: { seo: { robots: "User-agent: *" } } }] }); await on();
    const th = await (await req("GET", `/api/themes/${t.id}`)).json() as any; expect(th.theme?.design?.seo ?? th.doc?.design?.seo ?? th.design?.seo).toMatchObject({ robots: "User-agent: *", blogPageMeta: true });
  });
});

describe("routes.yaml deploy step", () => {
  const boot2 = async () => { const x = setup(); await x.req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await x.req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json(); const t = await (await x.req("POST", "/api/themes", { name: "Routes", siteId: site.id })).json(); return { ...x, site, t }; };
  it("applies the theme's routes only when asked, keeping a backup of the site's previous routes", async () => {
    const { req, site, t } = await boot2(); routesOnSite = "routes:\n  /legacy/: home\n"; received.length = 0;
    expect((await (await req("GET", `/api/sites/${site.id}/routes-backup`)).json()).error).toMatch(/No routes backup/);
    const d = await (await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true, applyRoutes: true })).json();
    expect(d.status).toBe("done"); const step = d.steps.find((s: any) => s.name === "routes"); expect(step).toMatchObject({ status: "done" }); expect(step.note).toMatch(/^Previous routes saved as a backup/);
    const up = received.find((r) => r.method === "POST" && r.path?.includes("/settings/routes/yaml"))!; expect(up.raw).toContain("/blog/"); expect(up.raw).toContain("template: home");
    const backup = await (await req("GET", `/api/sites/${site.id}/routes-backup`)).json(); expect(backup.yaml).toBe("routes:\n  /legacy/: home\n"); expect(typeof backup.at).toBe("number");
    received.length = 0; const again = await (await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true })).json();
    expect(again.steps.find((s: any) => s.name === "routes").status).toBe("skipped"); expect(received.some((r) => r.path?.includes("/settings/routes") && r.method !== "GET")).toBe(false);
    routesOnSite = undefined;
  });
  it("works when the site has no routes file, and a refusal only warns", async () => {
    const { req, site, t } = await boot2(); routesOnSite = undefined;
    const ok = await (await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true, applyRoutes: true })).json(); expect(ok.steps.find((s: any) => s.name === "routes").status).toBe("done");
    expect((await req("GET", `/api/sites/${site.id}/routes-backup`)).status).toBe(404); // nothing to back up
    failRoutes = true; try {
      const w = await (await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true, applyRoutes: true })).json();
      expect(w.status).toBe("done_with_warnings"); expect(w.steps.find((s: any) => s.name === "routes")).toMatchObject({ status: "failed" }); expect(w.steps.find((s: any) => s.name === "routes").note).toMatch(/Invalid routes file: line 3/);
      expect(w.steps.find((s: any) => s.name === "activating").status).toBe("done");
    } finally { failRoutes = false; }
  });
});

describe("my sections", () => {
  it("saves a section once and reuses it in another theme", async () => {
    const { req } = setup();
    await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const a = await (await req("POST", "/api/themes", { name: "A" })).json();
    const hero = a.theme.pages.home[0];
    const saved = await (await req("POST", "/api/my-sections", { name: "My hero", type: hero.type, settings: { ...hero.settings, title: "Reusable" } })).json();
    expect(saved.settings.title).toBe("Reusable");
    expect((await req("POST", "/api/my-sections", { name: "bad", type: "header", settings: {} })).status).toBe(400);
    expect((await req("POST", "/api/my-sections", { name: "bad", type: "nope", settings: {} })).status).toBe(400);
    const b = await (await req("POST", "/api/themes", { name: "B" })).json();
    const r = await (await req("POST", `/api/themes/${b.id}/commands`, { commands: [{ op: "addSection", page: "home", type: saved.type, settings: saved.settings, index: 0 }] })).json();
    expect(r.theme.pages.home[0].settings.title).toBe("Reusable");
    expect((await (await req("GET", "/api/my-sections")).json()).length).toBe(1);
    await req("DELETE", `/api/my-sections/${saved.id}`);
    expect((await (await req("GET", "/api/my-sections")).json()).length).toBe(0);
  });
});

describe("assets + export + deploy", () => {
  it("embeds uploaded images in the exported ZIP, rejects non-images, and validates", async () => {
    const { req } = setup();
    await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    expect((await req("POST", "/api/assets", new TextEncoder().encode("<svg onload=alert(1)>"))).status).toBe(415);
    expect((await req("POST", "/api/assets", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).status).toBe(415); // magic bytes alone (a truncated PNG) are not an image
    const a = await (await req("POST", "/api/assets", PNG)).json();
    const t = await (await req("POST", "/api/themes", { name: "Img" })).json();
    await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "updateSection", id: t.theme.pages.home[0].id, settings: { image: a.ref, imageAlt: "pic" } }] });
    const z = await req("GET", `/api/themes/${t.id}/export.zip`);
    expect(z.status).toBe(200);
    const files = unzipSync(new Uint8Array(await z.arrayBuffer()));
    expect(Object.keys(files)).toContain(`assets/images/${a.file}`);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["package.json", "default.hbs", "index.hbs", "post.hbs", "home.hbs", "routes.yaml"]));
    expect(new TextDecoder().decode(files["home.hbs"])).toContain(`{{asset "images/${a.file}"}}`);
  });
  it("exports a zip that carries the theme manifest at its root, with the stored model and picture metadata", async () => {
    const { req } = setup();
    await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const a = await (await req("POST", "/api/assets", PNG)).json();
    await req("PATCH", `/api/images/${a.file}`, { alt: "A tiny picture" });
    const t = await (await req("POST", "/api/themes", { name: "Manifest" })).json();
    await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "updateSection", id: t.theme.pages.home[0].id, settings: { image: a.ref } }] });
    const z = new Uint8Array(await (await req("GET", `/api/themes/${t.id}/export.zip`)).arrayBuffer());
    expect(Object.keys(unzipSync(z))).toContain("vestment.json"); expect(Object.keys(unzipSync(z)).filter((k) => k.endsWith("vestment.json"))).toEqual(["vestment.json"]);
    const r = readManifest(z); expect(r.ok).toBe(true); if (!r.ok) return;
    const stored = await (await req("GET", `/api/themes/${t.id}`)).json();
    expect(r.theme).toEqual(stored.theme);
    expect(r.images.get(a.file)?.alt).toBe("A tiny picture");
  });
  it("deploys via Admin API with a valid JWT and records pipeline steps; surfaces Ghost refusals", async () => {
    const { req } = setup();
    await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    expect((await (await req("GET", "/api/overview")).json()).sites[0]).toMatchObject({ siteId: site.id, deployedAt: null, connection: null, audit: null, speed: null, unpublished: null });
    expect(await (await req("POST", `/api/sites/${site.id}/test`, {})).json()).toMatchObject({ ok: true, title: "Mock Ghost" });
    expect((await (await req("GET", "/api/overview")).json()).sites[0].connection).toMatchObject({ ok: true, text: "Connected" }); // the dashboard shows the last test
    const t = await (await req("POST", "/api/themes", { name: "Deployable", siteId: site.id })).json();
    received.length = 0;
    const d = await (await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true })).json();
    expect(d.status).toBe("done"); expect(d.steps.map((s: any) => s.status)).toEqual(["done", "done", "done", "done", "done", "skipped", "skipped", "skipped", "skipped", "done"]);
    expect(received.some((r) => r.path?.includes("/settings/routes") && r.method !== "GET")).toBe(false); // routes are never touched unless asked
    expect(received.find((r) => r.method === "PUT" && r.path?.includes("/settings/"))?.body.settings[0]).toMatchObject({ key: "accent_color", value: "#4f46e5" });
    // typography goes to Ghost's Design → Typography settings (Inter is in Ghost's list)
    expect(received.filter((r) => r.method === "PUT" && r.path?.includes("/settings/")).map((r) => r.body.settings).flat()).toEqual(expect.arrayContaining([{ key: "heading_font", value: "Inter" }, { key: "body_font", value: "Inter" }]));
    // Ghost keeps the brand_color value stored by an earlier deploy, so the deploy must write the theme's brand colour too
    expect(received.find((r) => r.method === "PUT" && r.path?.includes("/custom_theme_settings/"))?.body.custom_theme_settings).toEqual([{ key: "brand_color", value: "#4f46e5" }]);
    expect(d.steps.find((s: any) => s.name === "settings").note).toMatch(/Brand colour set/);
    expect(received.some((r) => r.path?.includes("/redirects/upload"))).toBe(false); // nothing to upload: step skipped
    const up = received.find((r) => r.path?.includes("/themes/upload"))!;
    expect(up.zipNames).toContain("package.json");
    expect(up.zipNames).toContain("vestment.json"); expect(readManifest(up.zip!).ok).toBe(true); // the deployed zip can be imported again
    // JWT shape
    const jwt = up.auth!.replace("Ghost ", "").split(".");
    expect(JSON.parse(Buffer.from(jwt[0], "base64url").toString())).toMatchObject({ alg: "HS256", kid: ADMIN_KEY.split(":")[0] });
    expect(JSON.parse(Buffer.from(jwt[1], "base64url").toString()).aud).toBe("/admin/");
    expect(received.some((r) => r.method === "PUT" && r.path?.includes("/themes/deployable/activate"))).toBe(true);
    expect((await (await req("GET", `/api/themes/${t.id}/versions`)).json()).some((v: any) => v.kind === "deploy")).toBe(true);
    // refusal: bad URL => failed deploy with a readable error
    const bad = await (await req("POST", "/api/sites", { name: "Dead", ghostUrl: "http://127.0.0.1:1", adminKey: ADMIN_KEY })).json();
    const t2 = await (await req("POST", "/api/themes", { name: "Unreachable", siteId: bad.id })).json();
    const f = await req("POST", `/api/themes/${t2.id}/deploy`, { confirmReplace: true });
    expect((await req("POST", `/api/themes/${t.id}/deploy`, { siteId: bad.id, confirmReplace: true })).status).toBe(400); // a site's theme cannot be pushed to another site
    expect(f.status).toBe(502); expect((await f.json()).steps.find((s: any) => s.name === "uploading").status).toBe("failed");
  });
  it("public API v1: create a draft post (never published) and list deploys with the API token", async () => {
    const { req, setCookie } = setup();
    const { apiToken } = await (await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" })).json();
    const site = await (await req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    setCookie("");
    const h = { authorization: `Bearer ${apiToken}` };
    received.length = 0;
    expect((await req("POST", `/api/v1/sites/${site.id}/posts`, { title: "Hi", html: "<p>x</p>", publish: true }, h)).status).toBe(400); // publishing is only done on the Ghost site
    expect(received.find((r) => r.path?.includes("/posts/"))).toBeUndefined();
    const p = await req("POST", `/api/v1/sites/${site.id}/posts`, { title: "Hi", html: "<p>x</p>", publish: false, tags: ["News"] }, h); // publish:false was always valid
    expect(p.status).toBe(201);
    expect(received.find((r) => r.path?.includes("/posts/"))?.body.posts[0]).toMatchObject({ title: "Hi", status: "draft", tags: [{ name: "News" }] });
    expect((await req("GET", "/api/v1/deploys", undefined, h)).status).toBe(200);
    expect(((await (await req("GET", "/api/v1/openapi.json", undefined, h)).json()) as any).paths).toHaveProperty("/api/v1/themes/{id}/deploy");
  });
});

describe("dashboard thumbnails", () => {
  it("serves a script-free preview for ?thumb=1 while the editor preview keeps its scripts", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await (await req("POST", "/api/themes", { name: "Thumb" })).json();
    const thumb = await req("GET", `/api/themes/${t.id}/preview/home?thumb=1`); const th = await thumb.text();
    expect(thumb.status).toBe(200); expect(th).not.toMatch(/<script\b(?![^>]*ld\+json)/); expect(thumb.headers.get("content-security-policy")).not.toContain("script-src"); expect(th).toContain("gb-hero-title");
    const full = await req("GET", `/api/themes/${t.id}/preview/home`); expect(await full.text()).toMatch(/<script/); expect(full.headers.get("content-security-policy")).toContain("script-src 'self'");
  });
  it("public API v2: every tool is a REST call, OpenAPI is generated from the registry, menu links and signups are fetchable", async () => {
    const { req, setCookie } = setup();
    const { apiToken } = await (await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" })).json();
    const site = await (await req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    setCookie(""); const h = { authorization: `Bearer ${apiToken}` };
    // tools over REST: authenticated, validated, and unknown tools are 404
    expect((await req("POST", "/api/v1/tools/list_templates", {})).status).toBe(401);
    const tpl = await (await req("POST", "/api/v1/tools/list_templates", {}, h)).json() as any; expect(tpl.result.map((t: any) => t.id)).toContain("blank");
    const made = await (await req("POST", "/api/v1/tools/create_theme", { name: "Via REST", template: "blank" }, h)).json() as any; expect(made.result.id).toBeTruthy();
    const bad = await req("POST", "/api/v1/tools/edit_theme", { themeId: made.result.id, commands: [{ op: "addSection", page: "home", type: "hero", settings: { primaryIcon: "<script>" } }] }, h); expect(bad.status).toBe(400);
    const missing = await req("POST", "/api/v1/tools/get_theme", {}, h); expect(missing.status).toBe(400); expect(((await missing.json()) as any).error).toMatch(/themeId/);
    expect((await req("POST", "/api/v1/tools/nope", {}, h)).status).toBe(404);
    // OpenAPI lists every tool with its JSON schema, plus the REST-only endpoints
    const oa = await (await req("GET", "/api/v1/openapi.json", undefined, h)).json() as any;
    expect(oa.paths["/api/v1/tools/edit_theme"].post.requestBody.content["application/json"].schema.properties).toHaveProperty("commands"); expect(oa.paths["/api/v1/tools/deploy_theme"].post["x-destructive"]).toBe(true);
    expect(oa.info.description).toMatch(/Authorization: Bearer/);
    // importing a theme installed on a mapped site is available to REST and MCP like every other capability
    expect(oa.paths["/api/v1/tools/list_site_themes"].post["x-destructive"]).toBe(false); expect(oa.paths["/api/v1/tools/import_site_theme"].post.requestBody.content["application/json"].schema.properties).toHaveProperty("name");
    expect((await req("POST", "/api/v1/tools/import_site_theme", { siteId: "nope" }, h)).status).toBe(400); // name is required
    expect((await req("POST", "/api/v1/tools/import_site_theme", { siteId: "nope", name: "x" }, h)).status).toBe(404); // unknown site
    for (const [path, op] of Object.entries<any>(oa.paths).filter(([k]) => k.startsWith("/api/v1/tools/"))) { const ex = op.post.requestBody.content["application/json"].example; expect(ex, path).toBeDefined(); }
    expect(oa.paths).toHaveProperty("/api/v1/sites/{id}/menu-links"); expect(oa.paths).toHaveProperty("/api/v1/forms/{formId}/submissions");
    // add a menu link: appended to the live menu, dropdowns use the "- " convention, duplicates and unsafe URLs refused
    received.length = 0;
    const add = await req("POST", `/api/v1/sites/${site.id}/menu-links`, { label: "Docs", url: "docs.example.com" }, h); expect(add.status).toBe(201);
    const put = received.find((r) => r.method === "PUT" && r.path?.includes("/settings/"))!; const nav = JSON.parse(put.body.settings[0].value); expect(put.body.settings[0].key).toBe("navigation");
    expect(nav).toEqual([{ label: "Real Nav", url: "http://x/real/" }, { label: "Docs", url: "https://docs.example.com" }]);
    await req("POST", `/api/v1/sites/${site.id}/menu-links`, { label: "Sub", url: "/sub/", dropdown: true }, h); expect(JSON.parse(received.filter((r) => r.method === "PUT" && r.path?.includes("/settings/")).pop()!.body.settings[0].value).pop().label).toBe("- Sub");
    expect(((await (await req("POST", `/api/v1/sites/${site.id}/menu-links`, { label: "Real Nav", url: "http://x/real/" }, h)).json()) as any).added).toBe(false);
    expect((await req("POST", `/api/v1/sites/${site.id}/menu-links`, { label: "Bad", url: "javascript:alert(1)" }, h)).status).toBe(400);
    // the same two operations as tools (MCP / assistant / REST)
    const menu = await (await req("POST", "/api/v1/tools/get_site_menu", { siteId: site.id }, h)).json() as any; expect(menu.result.navigation[0]).toEqual({ label: "Real Nav", url: "http://x/real/", dropdown: false });
    const viaTool = await (await req("POST", "/api/v1/tools/add_menu_link", { siteId: site.id, label: "Tool link", url: "/tool/" }, h)).json() as any; expect(viaTool.result.added).toBe(true);
    expect((await req("POST", "/api/v1/tools/add_menu_link", { siteId: site.id, label: "Bad", url: "data:text/html,x" }, h)).status).toBe(400);
    // site settings as tools: readable without code injection; changes validated, announcement text escaped, code injection untouchable
    const gs = await (await req("POST", "/api/v1/tools/get_site_settings", { siteId: site.id }, h)).json() as any; expect(gs.result).toMatchObject({ title: "Real Site Title", accent_color: "#123456" }); expect(JSON.stringify(gs.result)).not.toMatch(/codeinjection/);
    received.length = 0; const up = await (await req("POST", "/api/v1/tools/update_site_settings", { siteId: site.id, title: "New title", accent_color: "#112233", announcement: { text: "Sale <b>now</b> & more", visibility: ["visitors"], background: "dark" } }, h)).json() as any; expect(up.result.changed).toEqual(["title", "accent_color", "announcement"]);
    const sp = received.find((r) => r.method === "PUT" && r.path?.includes("/settings/"))!; const sv = Object.fromEntries(sp.body.settings.map((x: any) => [x.key, x.value])); expect(sv.title).toBe("New title"); expect(sv.announcement_content).toBe("<p>Sale &lt;b&gt;now&lt;/b&gt; &amp; more</p>"); expect(JSON.parse(sv.announcement_visibility)).toEqual(["visitors"]);
    expect((await req("POST", "/api/v1/tools/update_site_settings", { siteId: site.id, accent_color: "red" }, h)).status).toBe(400);
    received.length = 0; const inj = await req("POST", "/api/v1/tools/update_site_settings", { siteId: site.id, codeinjection_head: "<script>steal()</script>" }, h); expect(inj.status).toBe(400); expect(received.some((r) => r.method === "PUT")).toBe(false);
    await req("POST", "/api/v1/tools/update_site_settings", { siteId: site.id, announcement: { text: "" } }, h); const off = Object.fromEntries(received.find((r) => r.method === "PUT" && r.path?.includes("/settings/"))!.body.settings.map((x: any) => [x.key, x.value])); expect(off.announcement_content).toBe(""); expect(off.announcement_visibility).toBe("[]");
    // fetch entries
    const fid = "f_" + "a".repeat(20); expect(((await (await req("GET", `/api/v1/forms/${fid}/submissions`, undefined, h)).json()) as any).items).toEqual([]);
    expect((await req("GET", "/api/v1/forms/not-a-form/submissions", undefined, h)).status).toBe(404); expect((await req("GET", `/api/v1/forms/${fid}/submissions`)).status).toBe(401);
  });
  it("custom page templates: created by command, previewed, exported as custom-*.hbs, and unknown ones are 404", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await (await req("POST", "/api/themes", { name: "Tpl", template: "blank" })).json() as any;
    const r = await (await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "addTemplate", name: "Landing page" }, { op: "addSection", page: "custom-landing-page", type: "hero", settings: { title: "Landing hero" } }, { op: "setTemplateBrand", slug: "landing-page", brand: "#b91c1c" }] })).json() as any;
    expect(r.theme.customTemplates["landing-page"]).toEqual({ name: "Landing page", brand: "#b91c1c" }); expect(r.theme.pages["custom-landing-page"].some((s: any) => s.type === "hero")).toBe(true);
    const html = await (await req("GET", `/api/themes/${t.id}/preview/custom-landing-page`)).text(); expect(html).toContain("Landing hero"); expect(html).toContain("--gb-brand:#b91c1c");
    expect((await req("GET", `/api/themes/${t.id}/preview/custom-missing`)).status).toBe(404); expect((await req("GET", `/api/themes/${t.id}/preview/nope`)).status).toBe(404);
    const { unzipSync } = await import("fflate"); const zip = unzipSync(new Uint8Array(await (await req("GET", `/api/themes/${t.id}/export.zip`)).arrayBuffer())); expect(Object.keys(zip)).toContain("custom-landing-page.hbs");
    const bad = await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "custom-nope", type: "hero" }] }); expect(bad.status).toBe(400);
    const undo = await (await req("POST", `/api/themes/${t.id}/undo`, {})).json() as any; expect(Object.keys(undo.theme.customTemplates)).toEqual([]); // one undo step removes the whole batch
  });
  it("deploy can create a published page per custom template, switch an existing About page to its template, and add a Blog menu link once", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json() as any;
    const t = await (await req("POST", "/api/themes", { name: "Pages", template: "blank", siteId: site.id })).json() as any;
    await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "addTemplate", name: "About" }, { op: "addTemplate", name: "Landing page" }, { op: "addTemplate", name: "Press kit" }] });
    pagesOnSite = { about: { id: "about1", custom_template: "" }, "press-kit": { id: "pk1", custom_template: "custom-something-else" } };
    const deploy = async (o: object) => (await (await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true, ...o })).json()) as any; const step = (d: any, n: string) => d.steps.find((s: any) => s.name === n);
    // not requested: nothing touches pages
    received.length = 0; const off = await deploy({}); expect(step(off, "pages")).toMatchObject({ status: "skipped", note: "Not requested" }); expect(received.filter((r) => r.path?.includes("/admin/pages/")).map((r) => r.method + " " + r.path)).toEqual([]);
    // requested: one created and published, About switched, a page with another template left alone
    received.length = 0; const on = await deploy({ createPages: true }); expect(step(on, "pages").status).toBe("done"); expect(step(on, "pages").note).toBe("1 created, 1 existing page switched to the template, 1 already had a template (left alone)");
    const created = received.find((r) => r.method === "POST" && r.path?.includes("/pages/"))!.body.pages[0]; expect(created).toMatchObject({ title: "Landing page", slug: "landing-page", custom_template: "custom-landing-page", status: "published" });
    const switched = received.find((r) => r.method === "PUT" && r.path?.includes("/pages/about1/"))!; expect(switched.body.pages[0]).toMatchObject({ custom_template: "custom-about" }); expect(received.some((r) => r.path?.includes("/pages/pk1/") && r.method === "PUT")).toBe(false);
    // the Blog link is added the first time routes are applied (and only then), keeping the existing links
    received.length = 0; const first = await deploy({ applyRoutes: true }); expect(step(first, "routes").note).toMatch(/Added a Blog link to the menu/);
    const nav = JSON.parse(received.find((r) => r.method === "PUT" && r.path?.includes("/settings/") && r.body?.settings?.some((s: any) => s.key === "navigation"))!.body.settings.find((s: any) => s.key === "navigation").value); expect(nav).toEqual([{ label: "Real Nav", url: "http://x/real/" }, { label: "Blog", url: "/blog/" }]);
    received.length = 0; const again = await deploy({ applyRoutes: true }); expect(step(again, "routes").note ?? "").not.toMatch(/Blog link/); expect(received.some((r) => r.method === "PUT" && r.body?.settings?.some((s: any) => s.key === "navigation"))).toBe(false);
    pagesOnSite = {};
  });
});

describe("dropdown prefixes in the live menu", () => {
  it("reads > and | children, and a new child reuses the prefix already in use", async () => {
    const { req } = setup(); const { apiToken } = await (await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" })).json(); const h = { authorization: `Bearer ${apiToken}` };
    const site = await (await req("POST", "/api/sites", { name: "M", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    liveNav = [{ label: "Home", url: "/" }, { label: "Products", url: "/p/" }, { label: "> Plans", url: "/plans/" }, { label: "| Docs", url: "/docs/" }];
    try {
      const m = await (await req("GET", `/api/sites/${site.id}/menu`)).json(); expect(m.navigation.map((l: any) => [l.label, l.dropdown])).toEqual([["Home", false], ["Products", false], ["Plans", true], ["Docs", true]]); expect(m.marker).toBe(">");
      const viaTool = await (await req("POST", "/api/v1/tools/get_site_menu", { siteId: site.id }, h)).json() as any; expect(viaTool.result.navigation.filter((l: any) => l.dropdown).length).toBe(2);
      received.length = 0; await req("POST", `/api/v1/sites/${site.id}/menu-links`, { label: "Blog", url: "/blog/", dropdown: true }, h);
      const put = received.filter((r) => r.method === "PUT" && r.path?.includes("/settings/")).pop()!; expect(JSON.parse(put.body.settings[0].value).pop().label).toBe("> Blog");
      expect(((await (await req("POST", `/api/v1/sites/${site.id}/menu-links`, { label: "Plans", url: "/plans/", dropdown: true }, h)).json()) as any).added).toBe(false); // already there under another prefix
    } finally { liveNav = [{ label: "Real Nav", url: "http://x/real/" }]; }
  });
  it("deploys the menu with the theme's chosen prefix", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await req("POST", "/api/sites", { name: "D", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json(); const t = await (await req("POST", "/api/themes", { name: "T", siteId: site.id })).json();
    await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "setMenu", navigation: [{ label: "Home", url: "/" }, { label: "Products", url: "/p/" }, { label: "Plans", url: "/plans/", dropdown: true }], marker: "|" }] });
    received.length = 0; await req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true });
    const nav = received.find((r) => r.method === "PUT" && r.body?.settings?.some((x: any) => x.key === "navigation"))!; expect(JSON.parse(nav.body.settings.find((x: any) => x.key === "navigation").value).map((l: any) => l.label)).toEqual(["Home", "Products", "| Plans"]);
  });
});

describe("renaming a theme", () => {
  it("shows the new name in the theme list, and can be undone", async () => {
    const { req } = setup(); await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const t = await (await req("POST", "/api/themes", { name: "Old name" })).json();
    expect((await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "New name" }] })).status).toBe(200);
    const names = async () => (await (await req("GET", "/api/themes")).json()).map((x: any) => x.name);
    expect(await names()).toEqual(["New name"]);
    await req("POST", `/api/themes/${t.id}/undo`); expect(await names()).toEqual(["Old name"]);
    expect((await req("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "" }] })).status).toBe(400);
  });
});


describe("scheduled deploy", () => {
  const boot = async (extra: Parameters<typeof setup>[0] = {}) => {
    activeTheme = "source"; failUpload = false; uploadDelay = 0;
    const x = setup(extra); await x.req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await x.req("POST", "/api/sites", { name: "Blog", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    const t = await (await x.req("POST", "/api/themes", { name: "Sched", siteId: site.id })).json();
    const slug = (await (await x.req("GET", `/api/themes/${t.id}`)).json()).theme.slug as string;
    const auto = `/api/themes/${t.id}/auto-deploy`;
    const run = async () => (await x.req("POST", `${auto}/run`, {})).json();
    const manual = async () => { activeTheme = slug; return (await x.req("POST", `/api/themes/${t.id}/deploy`, { confirmReplace: true })).json(); };
    const uploads = () => received.filter((r) => r.path?.includes("/themes/upload")).length;
    const deployVersions = () => (x.db.prepare("SELECT COUNT(*) n FROM versions WHERE theme_id=? AND kind='deploy'").get(t.id) as any).n as number;
    return { ...x, site, t, slug, auto, run, manual, uploads, deployVersions };
  };
  it("has defaults, round-trips settings and rejects odd intervals", async () => {
    const { req, auto } = await boot();
    expect(await (await req("GET", auto)).json()).toMatchObject({ enabled: false, everyHours: 24, mode: "pinned" });
    const r = await (await req("PUT", auto, { enabled: true, everyHours: 6, mode: "current" })).json();
    expect(r).toMatchObject({ enabled: true, everyHours: 6, mode: "current" }); expect(r.nextDue).toBeGreaterThan(Date.now());
    expect(await (await req("GET", auto)).json()).toMatchObject({ enabled: true, everyHours: 6, mode: "current" });
    expect((await req("PUT", auto, { everyHours: 5 })).status).toBe(400);
  });
  it("is unchanged right after a manual deploy (hashing is deterministic)", async () => {
    const b = await boot(); await b.manual(); const before = b.uploads();
    const r = await b.run(); expect(r.lastStatus).toBe("unchanged"); expect(b.uploads()).toBe(before);
  });
  it("pinned ignores later edits and writes no deploy version; current publishes them", async () => {
    const b = await boot(); await b.manual(); const versions = b.deployVersions(), before = b.uploads();
    await b.req("POST", `/api/themes/${b.t.id}/commands`, { commands: [{ op: "updateDesign", patch: { brand: "#aa2200" } }] });
    expect((await b.run()).lastStatus).toBe("unchanged"); expect(b.uploads()).toBe(before);
    await b.req("PUT", b.auto, { mode: "current" });
    const r = await b.run(); expect(r.lastStatus).toBe("done"); expect(b.uploads()).toBe(before + 1);
    expect(b.deployVersions()).toBe(versions); // automatic runs never move the pin
  });
  it("pushes a changed calendar feed, and keeps the page when Google cannot be read", async () => {
    let feed = "A"; let down = false;
    const soon = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10).replace(/-/g, "");
    const ics = (n: string) => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:${soon}\r\nSUMMARY:Event ${n}\r\nUID:${n}@x\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
    const b = await boot({ fetchIcs: async () => { if (down) throw new Error("Google answered 500"); return ics(feed); } });
    await b.req("POST", `/api/themes/${b.t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "event-list", settings: { googleCalendar: "me@gmail.com" } }] });
    await b.manual(); const before = b.uploads();
    expect((await b.run()).lastStatus).toBe("unchanged");
    feed = "B"; const r = await b.run(); expect(r.lastStatus).toBe("done"); expect(b.uploads()).toBe(before + 1);
    feed = "C"; down = true; const k = await b.run();
    expect(k.lastStatus).toBe("skipped"); expect(b.uploads()).toBe(before + 1); expect(k.fails).toBe(0);
  });
  it("never replaces another live theme", async () => {
    const b = await boot(); await b.manual(); await b.req("PUT", b.auto, { mode: "current" });
    await b.req("POST", `/api/themes/${b.t.id}/commands`, { commands: [{ op: "updateDesign", patch: { brand: "#0a0b0c" } }] }); activeTheme = "casper"; const before = b.uploads();
    const r = await b.run(); expect(r).toMatchObject({ lastStatus: "skipped", fails: 0 }); expect(r.lastNote).toContain("casper"); expect(b.uploads()).toBe(before);
  });
  it("skips quietly while a manual deploy is running", async () => {
    const b = await boot(); await b.manual(); uploadDelay = 400;
    await b.req("POST", `/api/themes/${b.t.id}/commands`, { commands: [{ op: "updateDesign", patch: { brand: "#112233" } }] });
    await b.req("PUT", b.auto, { mode: "current" });
    const slow = await b.req("POST", `/api/themes/${b.t.id}/deploy`, { confirmReplace: true, wait: false }); expect(slow.status).toBe(202);
    const r = await b.run(); expect(r).toMatchObject({ lastStatus: "skipped", fails: 0 });
    await new Promise((res) => setTimeout(res, 800));
  });
  it("skips a theme with no linked site", async () => {
    const b = await boot(); b.db.prepare("UPDATE themes SET site_id=NULL WHERE id=?").run(b.t.id);
    expect((await b.run()).lastStatus).toBe("skipped");
  });
  it("pauses after three failed uploads", async () => {
    const b = await boot(); await b.req("PUT", b.auto, { enabled: true, mode: "current" }); activeTheme = b.slug; failUpload = true;
    let r: any; for (let i = 0; i < 3; i++) r = await b.run();
    expect(r).toMatchObject({ enabled: false, lastStatus: "paused", fails: 3 });
  });
  it("pinned mode needs a manual deploy first", async () => {
    const b = await boot(); const before = b.uploads(); const r = await b.run();
    expect(r.lastStatus).toBe("skipped"); expect(r.lastNote).toContain("by hand"); expect(b.uploads()).toBe(before);
  });
  it("a deploy to another site, or one that failed, never moves the pin", async () => {
    const b = await boot(); await b.manual(); const before = b.uploads();
    const edit = (brand: string) => b.req("POST", `/api/themes/${b.t.id}/commands`, { commands: [{ op: "updateDesign", patch: { brand } }] });
    const site2 = await (await b.req("POST", "/api/sites", { name: "Staging", ghostUrl: mockUrl, adminKey: ADMIN_KEY })).json();
    await edit("#aa2200"); await b.req("POST", `/api/themes/${b.t.id}/deploy`, { siteId: site2.id, confirmReplace: true });
    expect((await b.run()).lastStatus).toBe("unchanged"); // staging got the draft; production keeps the pinned version
    await edit("#00aa22"); failUpload = true; await b.req("POST", `/api/themes/${b.t.id}/deploy`, { confirmReplace: true }); failUpload = false;
    expect((await b.run()).lastStatus).toBe("unchanged");
    expect(received.filter((r) => r.path?.includes("/themes/upload")).length).toBeGreaterThan(before); // (the staging and failed attempts)
  });
  it("leaves the site's menu, redirects and settings alone", async () => {
    const b = await boot();
    await b.req("POST", `/api/themes/${b.t.id}/commands`, { commands: [{ op: "setMenu", navigation: [{ label: "Docs", url: "/docs/" }], secondary: [] }, { op: "setRedirects", redirects: [{ from: "/old/", to: "/new/", permanent: true }] }] });
    await b.manual(); await b.req("PUT", b.auto, { mode: "current" });
    await b.req("POST", `/api/themes/${b.t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "faq" }] });
    received.length = 0; const r = await b.run(); expect(r.lastStatus).toBe("done");
    expect(received.some((x) => x.path?.includes("/themes/upload"))).toBe(true);
    expect(received.filter((x) => x.method === "PUT" && x.path?.includes("/settings/")).length).toBe(0);
    expect(received.some((x) => x.path?.includes("/redirects/upload"))).toBe(false);
  });
  it("two runs at once upload once", async () => {
    const b = await boot(); await b.manual(); await b.req("PUT", b.auto, { mode: "current" });
    await b.req("POST", `/api/themes/${b.t.id}/commands`, { commands: [{ op: "updateDesign", patch: { brand: "#654321" } }] });
    const before = b.uploads(); uploadDelay = 150; await Promise.all([b.run(), b.run()]); expect(b.uploads()).toBe(before + 1);
  });
  it("the timer runs only due themes, once", async () => {
    const b = await boot(); await b.manual(); await b.req("PUT", b.auto, { enabled: true, everyHours: 6 });
    const due = Date.now() + 7 * 3600_000; await b.app.autoDeployTick(Date.now()); expect((await (await b.req("GET", b.auto)).json()).lastRun).toBeNull();
    await b.app.autoDeployTick(due); const first = (await (await b.req("GET", b.auto)).json()).lastRun; expect(first).toBe(due);
    await b.app.autoDeployTick(due); expect((await (await b.req("GET", b.auto)).json()).lastRun).toBe(due);
  });
});
