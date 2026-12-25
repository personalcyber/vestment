import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { runAudit, cleanSuggestion, LIMITS, type Report } from "../src/audit.ts";

const page = (o: { title?: string; desc?: string; h1?: string[]; og?: boolean; imgs?: string; body?: string; robots?: string }) =>
  `<!doctype html><html><head>${o.title === undefined ? "<title>A valid page title here</title>" : `<title>${o.title}</title>`}${o.desc ? `<meta name="description" content="${o.desc}">` : ""}${o.og === false ? "" : '<meta property="og:image" content="https://x/y.png">'}${o.robots ? `<meta name="robots" content="${o.robots}">` : ""}</head><body><header><nav><a href="/about/">About</a></header><main>${(o.h1 ?? ["Main heading"]).map((h) => `<h1>${h}</h1>`).join("")}${o.imgs ?? ""}<p>Some real body text about the page so excerpts have content.</p>${o.body ?? ""}</main></body></html>`;
const GOOD_DESC = "A clear, helpful description of this page that is comfortably within the recommended range for search results.";
const DUP_DESC = "This is a duplicated meta description that is long enough to be valid but is reused across two pages.";
let srv: Server; let base = ""; let robots: "none" | "ok" | "nosm" = "ok"; const hits: string[] = [];
const sitemap = (urls: string[]) => `<?xml version="1.0"?><urlset>${urls.map((u) => `<url><loc>https://elsewhere.example${u}</loc></url>`).join("")}</urlset>`; // different origin on purpose

beforeAll(async () => {
  const pages: Record<string, string> = {
    "/": page({ title: "My Site Home Page", desc: "Short", h1: ["Welcome"], imgs: '<img src="a.png" alt="ok">' }),
    "/good-post/": page({ title: "A Good Post About Gardens", desc: `${GOOD_DESC} Variant 1.`, body: '<a href="/cdn-cgi/l/email-protection#abc">e</a><a href="/cdn-cgi/content?id=abc">t</a><a href="/hidden-trap/" rel="nofollow" aria-hidden="true">x</a><a href="/visible-nofollow/" rel="nofollow">v</a><a href="/dup-a/">link</a><a href="https://other.example/x">ext</a><a href="mailto:a@b.co">m</a>' }),
    "/bad-post/": page({ title: "", h1: [], og: false, robots: "noindex", imgs: '<img src="a.png"><img src="b.png" alt=""><img src="c.png" alt="has">', body: '<a href="#">x</a><a href="">y</a><a href="/missing-page/">gone</a><a name="anchor-no-href">z</a>' }),
    "/dup-a/": page({ title: "Same Title On Two Pages", desc: DUP_DESC, body: '<a href="/missing-page/">gone</a>' }),
    "/dup-b/": page({ title: "Same Title On Two Pages", desc: DUP_DESC }),
    "/long-title/": page({ title: "An extremely long title that goes well beyond what search engines will display in results", desc: `${GOOD_DESC} Variant 2.`, h1: ["One", "Two"] }),
    "/about/": page({ title: "About Us And Our Team", desc: `${GOOD_DESC} Variant 3.` }),
    "/tag/news/": page({ title: "News Archive Page", desc: `${GOOD_DESC} Variant 4.` }),
    "/huge/": page({ title: "Huge page title ok", desc: `${GOOD_DESC} Variant 5.`, body: "<p>" + "x".repeat(3 * 1024 * 1024) + "</p>" }),
  };
  srv = createServer((req, res) => {
    const url = req.url ?? "/"; hits.push(`${req.method} ${url}`);
    const send = (code: number, body: string, type = "text/html") => { res.statusCode = code; res.setHeader("content-type", type); res.end(body); };
    if (url === "/sitemap.xml") return send(200, `<?xml version="1.0"?><sitemapindex><sitemap><loc>https://elsewhere.example/sitemap-posts.xml</loc></sitemap><sitemap><loc>https://elsewhere.example/sitemap-pages.xml</loc></sitemap><sitemap><loc>https://elsewhere.example/sitemap-tags.xml</loc></sitemap></sitemapindex>`, "application/xml");
    if (url === "/sitemap-posts.xml") return send(200, sitemap(["/good-post/", "/bad-post/", "/dup-a/", "/dup-b/", "/long-title/", "/gone-in-sitemap/", "/ext/", "/huge/"]), "application/xml");
    if (url === "/sitemap-pages.xml") return send(200, sitemap(["/about/"]), "application/xml");
    if (url === "/sitemap-tags.xml") return send(200, sitemap(["/tag/news/"]), "application/xml");
    if (url === "/robots.txt") return robots === "none" ? send(404, "nope") : send(200, robots === "ok" ? "User-agent: *\nSitemap: https://x/sitemap.xml" : "User-agent: *", "text/plain");
    if (url === "/ext/") { res.statusCode = 301; res.setHeader("location", "https://evil.example/landing"); return res.end(); }
    if (url === "/missing-page/" || url === "/gone-in-sitemap/") return send(404, "not found");
    if (pages[url]) return send(200, pages[url]);
    send(404, "not found");
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(srv.address() as any).port}`;
});
afterAll(() => { srv.close(); });

const find = (r: Report, code: string, path?: string) => r.issues.filter((i) => i.code === code && (!path || new URL(i.url).pathname === path));
const has = (r: Report, code: string, path?: string) => find(r, code, path).length > 0;

describe("site audit", () => {
  let report: Report;
  beforeAll(async () => { hits.length = 0; report = await runAudit(base); });

  it("discovers pages from the sitemap index, trusting only the site's own origin", () => {
    expect(report.summary.pages).toBeGreaterThanOrEqual(8); expect(report.pages.map((p) => p.path)).toEqual(expect.arrayContaining(["/", "/good-post/", "/about/", "/tag/news/"]));
    expect(report.pages.find((p) => p.path === "/tag/news/")?.type).toBe("tag"); expect(report.pages.find((p) => p.path === "/good-post/")).toMatchObject({ type: "post", slug: "good-post" });
    expect(report.pages.find((p) => p.path === "/about/")?.type).toBe("page"); expect(report.pages.find((p) => p.path === "/")?.type).toBe("home");
    expect(hits.every((h) => !h.includes("elsewhere"))).toBe(true); // sitemap URLs pointing elsewhere were fetched from our origin only
  });
  it("skips Cloudflare-injected /cdn-cgi/ links and hidden nofollow trap links, but still reports real 404s", () => {
    expect(hits.some((h) => h.includes("/cdn-cgi/") || h.includes("/hidden-trap/"))).toBe(false);
    expect(find(report, "broken_link").some((i) => i.url.includes("/cdn-cgi/") || i.url.includes("/hidden-trap/"))).toBe(false);
    expect(find(report, "broken_link", "/visible-nofollow/")).toHaveLength(1); // nofollow alone is not enough to skip
    expect(find(report, "broken_link", "/missing-page/")).toHaveLength(1);
  });
  it("flags missing, short and long titles and descriptions as fix/improve", () => {
    expect(find(report, "title_missing", "/bad-post/")[0]).toMatchObject({ severity: "fix", fixable: "title" });
    expect(find(report, "title_long", "/long-title/")[0]).toMatchObject({ severity: "improve", fixable: "title" });
    expect(find(report, "meta_description_missing", "/bad-post/")[0]).toMatchObject({ severity: "fix", fixable: "meta_description" });
    expect(has(report, "meta_description_short", "/")).toBe(false); // the home page is reported once, as the site description
    expect(has(report, "site_description_short")).toBe(true);
    expect(has(report, "title_missing", "/good-post/")).toBe(false); expect(has(report, "meta_description_missing", "/good-post/")).toBe(false);
    expect(report.issues.filter((i) => new URL(i.url).pathname === "/good-post/" && i.severity === "fix")).toEqual([]);
  });
  it("checks headings, images, sharing image, noindex and placeholder links", () => {
    expect(find(report, "h1_missing", "/bad-post/")[0].severity).toBe("fix"); expect(find(report, "h1_multiple", "/long-title/")[0].detail).toContain("One");
    expect(find(report, "img_alt_missing", "/bad-post/")[0].detail).toBe("1"); // alt="" is valid (decorative) and is not flagged
    expect(has(report, "og_image_missing", "/bad-post/")).toBe(true); expect(has(report, "page_noindex", "/bad-post/")).toBe(true);
    expect(find(report, "placeholder_link", "/bad-post/")[0].detail).toBe("2"); // "#" and empty; <a name> without href is not a link
    expect(find(report, "placeholder_link", "/bad-post/")[0].items).toEqual(["“x” in the page", "“y” in the page"]); // which links, and where
  });
  it("finds broken internal links with the pages that use them, and ignores external links", () => {
    const b = find(report, "broken_link", "/missing-page/"); expect(b).toHaveLength(1); expect(b[0].severity).toBe("fix"); expect(b[0].message).toMatch(/2 pages/); expect(b[0].message).toContain("/bad-post/");
    expect(hits.some((h) => h.includes("other.example"))).toBe(false); expect(has(report, "broken_link", "/dup-a/")).toBe(false); // a page that loaded fine is never a broken link
  });
  it("reports sitemap entries that fail or redirect off-site, and never follows the off-site redirect", () => {
    expect(find(report, "page_error", "/gone-in-sitemap/")[0].detail).toBe("HTTP 404");
    expect(find(report, "page_error", "/ext/")[0].detail).toMatch(/redirects to https:\/\/evil\.example/); expect(hits.some((h) => h.includes("evil"))).toBe(false);
  });
  it("detects duplicate titles and descriptions across pages", () => {
    expect(find(report, "duplicate_title").map((i) => new URL(i.url).pathname).sort()).toEqual(["/dup-a/", "/dup-b/"]);
    expect(find(report, "duplicate_description")).toHaveLength(2);
  });
  it("handles oversized pages without crashing, and checks robots.txt and the site description", async () => {
    expect(report.pages.find((p) => p.path === "/huge/")?.excerpt.length).toBeLessThanOrEqual(1500);
    expect(has(report, "robots_missing")).toBe(false); expect(has(report, "site_description_short")).toBe(true); expect(find(report, "site_description_short")[0].fixable).toBe("site_description");
    robots = "none"; expect(has(await runAudit(base), "robots_missing")).toBe(true);
    robots = "nosm"; expect(has(await runAudit(base), "robots_no_sitemap")).toBe(true); robots = "ok";
  });
  it("is deterministic, with stable issue ids and fixes sorted before improvements", async () => {
    const again = await runAudit(base); expect(again.issues.map((i) => i.id)).toEqual(report.issues.map((i) => i.id));
    expect(new Set(report.issues.map((i) => i.id)).size).toBe(report.issues.length);
    const firstImprove = report.issues.findIndex((i) => i.severity === "improve"); expect(report.issues.slice(firstImprove).every((i) => i.severity === "improve")).toBe(true);
    expect(report.summary).toMatchObject({ fix: report.issues.filter((i) => i.severity === "fix").length, improve: report.issues.filter((i) => i.severity === "improve").length });
  });
  it("reports progress and respects page limits", async () => {
    const seen: number[] = []; const r = await runAudit(base, { maxPages: 3, onProgress: (d) => seen.push(d) });
    expect(r.pages.length).toBeLessThanOrEqual(3); expect(seen.at(-1)).toBe(3); expect(r.notes.join()).toMatch(/Only the first 3 pages/);
  });
  it("copes with an unreachable site", async () => {
    const r = await runAudit("http://127.0.0.1:1"); expect(r.issues.some((i) => i.code === "sitemap_missing" || i.code === "page_error")).toBe(true);
  });
});

describe("suggestion cleanup", () => {
  it("strips quotes and labels and cuts at a word boundary within the limit", () => {
    expect(cleanSuggestion('"Fresh bread, baked daily"', "title")).toBe("Fresh bread, baked daily");
    expect(cleanSuggestion("Meta description: Learn how to grow tomatoes.", "meta_description")).toBe("Learn how to grow tomatoes.");
    const long = cleanSuggestion("word ".repeat(80), "meta_description"); expect(long.length).toBeLessThanOrEqual(LIMITS.descMax); expect(long.endsWith("word")).toBe(true);
    expect(cleanSuggestion("x ".repeat(60), "title").length).toBeLessThanOrEqual(LIMITS.titleMax);
  });
});

describe("web app manifest check", () => {
  const stub = (home: string, manifest?: { status: number; body: string }) => (async (input: any) => {
    const u = new URL(String(input)); const send = (status: number, body: string, type = "text/html") => new Response(body, { status, headers: { "content-type": type } });
    if (u.pathname === "/sitemap.xml") return send(200, `<urlset><url><loc>https://site.test/</loc></url></urlset>`, "application/xml");
    if (u.pathname === "/") return send(200, `<html><head><title>A valid page title here</title>${home}</head><body><main><h1>Home</h1></main></body></html>`);
    if (u.pathname === "/manifest/" && manifest) return send(manifest.status, manifest.body, "application/manifest+json");
    return send(404, "");
  }) as unknown as typeof fetch;
  const run = (f: typeof fetch) => runAudit("https://site.test/", { fetchImpl: f });
  it("reports a linked manifest that returns 404 as an error, and a site with none as an improvement", async () => {
    const broken = await run(stub('<link rel="manifest" href="/manifest/">'));
    expect(broken.issues.find((i) => i.code === "manifest_broken")).toMatchObject({ severity: "fix" }); expect(broken.issues.some((i) => i.code === "manifest_missing")).toBe(false);
    const none = await run(stub(""));
    expect(none.issues.find((i) => i.code === "manifest_missing")).toMatchObject({ severity: "improve" }); expect(none.issues.some((i) => i.code === "manifest_broken")).toBe(false);
  });
  it("passes a linked manifest that loads and has a name", async () => {
    const ok = await run(stub('<link rel="manifest" href="/manifest/">', { status: 200, body: '{"name":"Site","start_url":"/"}' }));
    expect(ok.issues.some((i) => i.code.startsWith("manifest_"))).toBe(false);
    const bad = await run(stub('<link rel="manifest" href="/manifest/">', { status: 200, body: "<html>not json</html>" }));
    expect(bad.issues.some((i) => i.code === "manifest_broken")).toBe(true);
  });
});

describe("pages that serve data", () => {
  it("skips a sitemap entry that is not a web page (the web manifest) instead of reporting a missing title and heading", async () => {
    const f = (async (input: any) => {
      const u = new URL(String(input)); const send = (b: string, type: string) => new Response(b, { status: 200, headers: { "content-type": type } });
      if (u.pathname === "/sitemap.xml") return send(`<urlset><url><loc>https://site.test/</loc></url><url><loc>https://site.test/manifest/</loc></url></urlset>`, "application/xml");
      if (u.pathname === "/manifest/") return send('{"name":"Site"}', "application/manifest+json; charset=utf-8");
      if (u.pathname === "/") return send(`<html><head><title>A valid page title here</title></head><body><main><h1>Home</h1></main></body></html>`, "text/html");
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;
    const r = await runAudit("https://site.test/", { fetchImpl: f });
    expect(r.pages.map((p) => p.path)).toEqual(["/"]); expect(r.issues.filter((i) => i.url.includes("/manifest/") && i.code !== "manifest_broken" && i.code !== "manifest_missing")).toEqual([]);
    expect(r.notes.join(" ")).toContain("/manifest/ is not a web page");
  });
});

describe("fix report export", () => {
  it("groups open findings by where the fix is made and carries the page's current text", async () => {
    const { buildFixReport, fixReportMarkdown } = await import("../src/auditReport.ts");
    const mk = (o: any) => ({ id: o.code + o.url, severity: "improve", type: "post", message: "m", ...o });
    const r: Report = { siteUrl: "https://s.test", started: 0, finished: 0, notes: ["n"], summary: { pages: 1, fix: 0, improve: 0 },
      pages: [{ url: "https://s.test/a/", path: "/a/", type: "post", slug: "a", status: 200, title: "Too long title", h1: "H", description: "d", excerpt: "body text" }],
      issues: [mk({ code: "title_long", url: "https://s.test/a/", slug: "a", fixable: "title" }), mk({ code: "post_img_alt_missing", url: "https://s.test/a/", slug: "a", fixable: "post_alt", items: ["https://s.test/i.png"] }),
        mk({ code: "robots_missing", url: "https://s.test/robots.txt", type: "site" }), mk({ code: "h1_missing", url: "https://s.test/a/", resolved: true })] } as any;
    const f = buildFixReport(r);
    expect(f.items.map((i) => [i.code, i.target])).toEqual([["title_long", "ghost_entry"], ["post_img_alt_missing", "ghost_entry"], ["robots_missing", "hosting"]]);
    expect(f.items[0]).toMatchObject({ current: { title: "Too long title", excerpt: "body text" }, limits: { max: LIMITS.titleMax } });
    expect(f.items[1].images).toEqual(["https://s.test/i.png"]);
    const md = fixReportMarkdown(f);
    expect(md).toContain("## Fix in Ghost (posts and pages) (2)"); expect(md).toContain("Current title: Too long title"); expect(md).toContain("## Fix in hosting");
    expect(md).not.toContain("h1_missing"); // resolved findings are left out
  });

  it("lists who links to a broken address and adds addresses visitors could not find", async () => {
    const { buildFixReport, fixReportMarkdown } = await import("../src/auditReport.ts");
    const r: Report = { siteUrl: "https://s.test", started: 0, finished: 0, notes: [], summary: { pages: 0, fix: 1, improve: 0 }, pages: [],
      issues: [{ id: "b", severity: "fix", code: "broken_link", url: "https://s.test/gone/", type: "other", message: "Broken link", fixable: "redirect", items: ["https://s.test/a/", "https://s.test/b/"] }] } as any;
    const f = buildFixReport(r, false, [{ path: "/old-post/", count: 3, last: 0, referrer: "https://x.test/" }, { path: "/assets/missing.png", count: 1, last: 0, kind: "asset", page: "/a/" }]);
    expect(f.items.find((i) => i.code === "broken_link")?.details).toEqual(["linked from https://s.test/a/", "linked from https://s.test/b/"]);
    expect(f.items.find((i) => i.code === "visitor_missing_page")).toMatchObject({ url: "https://s.test/old-post/", target: "ghost_settings" });
    expect(f.items.find((i) => i.code === "visitor_missing_file")?.details).toContain("used by the page /a/");
    expect(fixReportMarkdown(f)).toContain("301 redirect from /old-post/");
  });
});
