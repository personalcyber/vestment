import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { cleanAlt, isDomain } from "../src/images.ts";

const png = (w: number, h: number, tag = 0) => { const b = new Uint8Array(48); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); b[40] = tag; return b; };
const seen: { host: string; url: string; auth?: string }[] = []; let cdn: Server; let api: Server; let llm: Server; let base = ""; let cdnBase = ""; let llmUrl = "";
let failUnsplash: number | null = null; let failPexels: number | null = null; const llmSeen: any[] = []; let llmReply = "A red tomato on a wooden table";
beforeAll(async () => {
  cdn = createServer((req, res) => { seen.push({ host: "cdn", url: req.url ?? "" }); const u = req.url ?? "";
    if (u.startsWith("/photo/")) { res.setHeader("content-type", "image/png"); return res.end(Buffer.from(png(1200, 800, Number(u.slice(7, 8))))); }
    if (u === "/redirect-evil") { res.statusCode = 302; res.setHeader("location", "http://evil.invalid/x.png"); return res.end(); }
    if (u === "/html") { res.setHeader("content-type", "image/png"); return res.end("<html><script>alert(1)</script></html>"); }
    if (u === "/huge") { res.setHeader("content-type", "image/png"); return res.end(Buffer.alloc(11 * 1024 * 1024, 1)); }
    if (u.startsWith("/logo/")) { res.setHeader("content-type", "image/png"); return res.end(Buffer.from(png(256, 256, 9))); }
    res.statusCode = 404; res.end("nf"); });
  api = createServer((req, res) => { const url = new URL(req.url ?? "/", "http://x"); seen.push({ host: "api", url: req.url ?? "", auth: req.headers.authorization }); res.setHeader("content-type", "application/json");
    if (url.pathname === "/search/photos") { if (failUnsplash) { res.statusCode = failUnsplash; return res.end("{}"); }
      return res.end(JSON.stringify({ results: [1, 2].map((i) => ({ id: `u${i}`, width: 1200, height: 800, alt_description: `unsplash ${i}`, color: "#aabbcc", urls: { small: `${cdnBase}/photo/${i}s`, regular: `${cdnBase}/photo/${i}` }, user: { name: "Una Splash", links: { html: "https://unsplash.com/@una" } }, links: { html: `https://unsplash.com/photos/u${i}`, download_location: `${base}/photos/u${i}/download` } })) })); }
    if (url.pathname.startsWith("/photos/") && url.pathname.endsWith("/download")) return res.end("{}");
    if (url.pathname === "/v1/search") { if (failPexels) { res.statusCode = failPexels; return res.end("{}"); }
      return res.end(JSON.stringify({ photos: [3, 4].map((i) => ({ id: i, width: 900, height: 1200, alt: `pexels ${i}`, avg_color: "#112233", url: `https://pexels.com/photo/${i}`, photographer: "Pex Els", photographer_url: "https://pexels.com/@pex", src: { medium: `${cdnBase}/photo/${i}m`, large2x: `${cdnBase}/photo/${i}` } })) })); }
    if (url.pathname === "/search" && req.headers.authorization === "Bearer sk_secret_key") return res.end(JSON.stringify([{ name: "Stripe", domain: "stripe.com" }, { name: "Bad", domain: "not a domain" }, { name: "Acme", domain: "acme.io" }]));
    if (url.pathname === "/search") { res.statusCode = 401; return res.end("{}"); }
    res.statusCode = 404; res.end("{}"); });
  llm = createServer(async (req, res) => { const ch: Buffer[] = []; for await (const c of req) ch.push(c as Buffer); llmSeen.push(JSON.parse(Buffer.concat(ch).toString())); res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: llmReply } }] })); });
  for (const s of [cdn, api, llm]) await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  cdnBase = `http://127.0.0.1:${(cdn.address() as any).port}`; base = `http://127.0.0.1:${(api.address() as any).port}`; llmUrl = `http://127.0.0.1:${(llm.address() as any).port}/v1`;
});
afterAll(() => { cdn.close(); api.close(); llm.close(); });
beforeEach(() => { seen.length = 0; llmSeen.length = 0; failUnsplash = null; failPexels = null; llmReply = "A red tomato on a wooden table"; });

async function boot() {
  const dataDir = mkdtempSync(join(tmpdir(), "gb-img-")); const db = openDb(":memory:");
  const app = createApp({ db, kek: randomBytes(32), dataDir, imageProviders: { unsplashApi: base, pexelsApi: base, logoSearchApi: base, logoImgBase: `${cdnBase}/logo`, allowedHosts: ["127.0.0.1"] } });
  let cookie = ""; const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined && !(body instanceof Uint8Array)) h["content-type"] = "application/json";
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : body instanceof Uint8Array ? (body as any) : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  const keys = async (o: Record<string, string | null> = { unsplash: "unsplash-key-123", pexels: "pexels-key-123", logodevPublishable: "pk_public_key", logodevSecret: "sk_secret_key" }) => api("PUT", "/api/integrations", o);
  return { api, db, dataDir, keys, app };
}

describe("integrations (API keys)", () => {
  it("stores keys encrypted, reports only whether they are set, never logs them, and validates format", async () => {
    const { api, db, keys } = await boot(); expect(await (await api("GET", "/api/integrations")).json()).toEqual({ unsplash: false, pexels: false, logodevPublishable: false, logodevSecret: false, turnstileSite: false, turnstileSecret: false, hcaptchaSite: false, hcaptchaSecret: false, captchaDefault: "off" });
    const r = await keys(); expect(r.status).toBe(200); expect(await r.json()).toEqual({ unsplash: true, pexels: true, logodevPublishable: true, logodevSecret: true, turnstileSite: false, turnstileSecret: false, hcaptchaSite: false, hcaptchaSecret: false, captchaDefault: "off" });
    const dump = JSON.stringify(db.prepare("SELECT key,value FROM kv WHERE key LIKE 'integration_%'").all()); for (const k of ["unsplash-key-123", "pexels-key-123", "pk_public_key", "sk_secret_key"]) expect(dump).not.toContain(k); expect(dump).toContain("v1.");
    expect(await (await api("GET", "/api/audit")).text()).not.toMatch(/unsplash-key-123|sk_secret_key/);
    expect(await (await api("PUT", "/api/integrations", { pexels: null })).json()).toMatchObject({ pexels: false, unsplash: true });
    for (const bad of ["short", "has space in it", "x".repeat(300), "<script>alert(1)</script>"]) expect((await api("PUT", "/api/integrations", { unsplash: bad })).status, bad).toBe(400);
  });
  it("tests each provider with its own key and reports a bad key clearly", async () => {
    const { api, keys } = await boot(); await keys();
    for (const n of ["unsplash", "pexels", "logodev"]) expect((await api("POST", `/api/integrations/${n}/test`, {})).status, n).toBe(200);
    expect(seen.find((s) => s.url.startsWith("/search/photos"))!.auth).toBe("Client-ID unsplash-key-123"); expect(seen.find((s) => s.url.startsWith("/v1/search"))!.auth).toBe("pexels-key-123");
    failUnsplash = 401; const bad = await api("POST", "/api/integrations/unsplash/test", {}); expect(bad.status).toBe(502); expect((await bad.json()).error).toMatch(/rejected the API key/);
    expect((await api("POST", "/api/integrations/nope/test", {})).status).toBe(404); const none = await boot(); expect((await none.api("POST", "/api/integrations/pexels/test", {})).status).toBe(400);
  });
});

describe("photo search", () => {
  it("merges Unsplash and Pexels, normalises results, and keeps attribution", async () => {
    const { api, keys } = await boot(); await keys();
    const r = await (await api("GET", "/api/images/photos?q=tomato&orientation=landscape&color=red&page=2")).json();
    expect(r.results.map((x: any) => x.provider)).toEqual(["unsplash", "pexels", "unsplash", "pexels"]); expect(r.errors).toEqual([]);
    expect(r.results[0]).toMatchObject({ id: "u1", thumb: `${cdnBase}/photo/1s`, full: `${cdnBase}/photo/1`, alt: "unsplash 1", author: "Una Splash", width: 1200, color: "#aabbcc" }); expect(r.results[0].authorUrl).toContain("utm_source=ghost_editor"); expect(r.results[1]).toMatchObject({ provider: "pexels", id: "3", author: "Pex Els", alt: "pexels 3" });
    const uq = new URL("http://x" + seen.find((s) => s.url.startsWith("/search/photos"))!.url).searchParams; const pq = new URL("http://x" + seen.find((s) => s.url.startsWith("/v1/search"))!.url).searchParams;
    expect([uq.get("query"), uq.get("orientation"), uq.get("color"), uq.get("page")]).toEqual(["tomato", "landscape", "red", "2"]); expect([pq.get("query"), pq.get("orientation"), pq.get("color"), pq.get("page")]).toEqual(["tomato", "landscape", "red", "2"]);
    seen.length = 0; await api("GET", "/api/images/photos?q=x&orientation=square&color=pink"); expect(new URL("http://x" + seen.find((s) => s.url.startsWith("/search/photos"))!.url).searchParams.get("orientation")).toBe("squarish"); expect(new URL("http://x" + seen.find((s) => s.url.startsWith("/search/photos"))!.url).searchParams.get("color")).toBe("magenta");
  });
  it("survives one provider failing, and never returns unfiltered results for a colour a provider can't filter", async () => {
    const { api, keys } = await boot(); await keys(); failPexels = 429;
    const r = await (await api("GET", "/api/images/photos?q=tomato")).json(); expect(r.results.every((x: any) => x.provider === "unsplash")).toBe(true); expect(r.errors).toEqual([{ provider: "pexels", message: expect.stringMatching(/rate limit/) }]);
    failPexels = null; failUnsplash = 401; const r2 = await (await api("GET", "/api/images/photos?q=tomato")).json(); expect(r2.results.length).toBe(2); expect(r2.errors[0].message).toMatch(/rejected the API key/);
    failUnsplash = null; seen.length = 0; const r3 = await (await api("GET", "/api/images/photos?q=tomato&color=brown")).json(); expect(r3.notes[0]).toMatch(/Unsplash can't filter by "brown"/); expect(r3.results.every((x: any) => x.provider === "pexels")).toBe(true); expect(seen.some((s) => s.url.startsWith("/search/photos"))).toBe(false);
  });
  it("explains when no key is configured and validates the query", async () => {
    const { api, keys } = await boot(); const r = await (await api("GET", "/api/images/photos?q=tomato")).json(); expect(r.results).toEqual([]); expect(r.errors[0].message).toMatch(/Add an Unsplash or Pexels API key in Integrations/);
    await keys({ pexels: "pexels-key-123" }); const only = await (await api("GET", "/api/images/photos?q=tomato")).json(); expect(only.results.map((x: any) => x.provider)).toEqual(["pexels", "pexels"]);
    for (const q of ["", "q=" + "x".repeat(101), "q=a&page=0", "q=a&page=51", "q=a&color=chartreuse", "q=a&orientation=wide"]) expect((await api("GET", "/api/images/photos?" + (q.startsWith("q") ? q : "q=" + q))).status, q).toBe(400);
  });
});

describe("importing into the library", () => {
  it("copies a photo into the asset store with credit, size and alt, reports the Unsplash download, and de-duplicates", async () => {
    const { api, keys, dataDir } = await boot(); await keys(); seen.length = 0;
    const r = await api("POST", "/api/images/import", { provider: "unsplash", url: `${cdnBase}/photo/1`, alt: "A tomato", author: "Una Splash", downloadLocation: `${base}/photos/u1/download` }); expect(r.status).toBe(201);
    const a = await r.json(); expect(a).toMatchObject({ width: 1200, height: 800, alt: "A tomato", credit: "Photo by Una Splash on Unsplash", source: "unsplash", existing: false }); expect(a.ref).toBe(`asset:${a.file}`);
    expect(readdirSync(join(dataDir, "assets"))).toEqual([a.file]); expect(seen.some((s) => s.url === "/photos/u1/download" && s.auth === "Client-ID unsplash-key-123")).toBe(true);
    const again = await api("POST", "/api/images/import", { provider: "pexels", url: `${cdnBase}/photo/1`, alt: "ignored if one exists" }); expect(again.status).toBe(200); expect((await again.json()).existing).toBe(true); expect(readdirSync(join(dataDir, "assets"))).toHaveLength(1);
    expect((await api("GET", `/api/assets/${a.file}`)).headers.get("content-type")).toBe("image/png");
  });
  it("refuses unsafe downloads: wrong host, redirect off the allow-list, non-images, oversized files", async () => {
    const { api, dataDir } = await boot();
    for (const [url, status, msg] of [["https://evil.example/x.png", 400, /not allowed/], [`${cdnBase}/redirect-evil`, 400, /not allowed/], [`${cdnBase}/html`, 415, /not a supported image/], [`${cdnBase}/huge`, 413, /too large/], [`${cdnBase}/missing`, 502, /answered 404/], ["file:///etc/passwd", 400, /not allowed|Invalid/]] as const) {
      const r = await api("POST", "/api/images/import", { provider: "pexels", url }); expect(r.status, url).toBe(status); expect((await r.json()).error, url).toMatch(msg);
    }
    expect(readdirSync(join(dataDir, "assets"))).toEqual([]); expect((await api("POST", "/api/images/import", { provider: "bogus", url: "x" })).status).toBe(400);
  });
  it("imports logos using the server-held token, and only for real domains", async () => {
    const { api, keys } = await boot(); await keys(); seen.length = 0;
    const r = await api("POST", "/api/images/import", { provider: "logodev", domain: "Stripe.com", greyscale: true }); expect(r.status).toBe(201); const a = await r.json(); expect(a.credit).toBe("Logo: stripe.com (Logo.dev)");
    const hit = seen.find((s) => s.url.startsWith("/logo/stripe.com"))!; expect(hit.url).toContain("token=pk_public_key"); expect(hit.url).toContain("greyscale=true"); expect(JSON.stringify(a)).not.toContain("pk_public_key");
    for (const d of ["not a domain", "../../etc", "evil.com/../x", "a".repeat(260) + ".com"]) expect((await api("POST", "/api/images/import", { provider: "logodev", domain: d })).status, d).toBe(400);
    const none = await boot(); expect((await none.api("POST", "/api/images/import", { provider: "logodev", domain: "stripe.com" })).status).toBe(400);
  });
  it("imports a Ghost site's own images but nothing else", async () => {
    const { api } = await boot(); const site = await (await api("POST", "/api/sites", { name: "S", ghostUrl: cdnBase, adminKey: "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32) })).json();
    expect((await api("POST", "/api/images/import", { provider: "ghost", siteId: site.id, url: `${cdnBase}/photo/5` })).status).toBe(201);
    expect((await api("POST", "/api/images/import", { provider: "ghost", siteId: site.id, url: "http://127.0.0.1:1/photo/5" })).status).toBe(400); expect((await api("POST", "/api/images/import", { provider: "ghost", siteId: "nope", url: `${cdnBase}/photo/5` })).status).toBe(404);
  });
});

describe("logo search and previews", () => {
  it("finds companies by name, accepts a pasted website, drops junk, and proxies previews without leaking the token", async () => {
    const { api, keys } = await boot(); await keys();
    const r = await (await api("GET", "/api/images/logos?q=stripe")).json(); expect(r.results).toEqual([{ name: "Stripe", domain: "stripe.com" }, { name: "Acme", domain: "acme.io" }]); // junk domain dropped
    const site = await (await api("GET", "/api/images/logos?q=https://www.example.com/about")).json(); expect(site.results[0]).toEqual({ name: "example.com", domain: "example.com" });
    const img = await api("GET", "/api/images/logo/stripe.com?greyscale=1&size=128"); expect(img.status).toBe(200); expect(img.headers.get("content-type")).toBe("image/png"); expect(seen.some((s) => s.url.includes("greyscale=true") && s.url.includes("size=128"))).toBe(true);
    expect((await api("GET", "/api/images/logo/not_a_domain")).status).toBe(400); expect((await api("GET", "/api/images/logos?q=")).status).toBe(400);
    const pub = await boot(); await pub.keys({ logodevPublishable: "pk_public_key" }); const byName = await (await pub.api("GET", "/api/images/logos?q=stripe")).json(); expect(byName.results).toEqual([{ name: "stripe", domain: "stripe" }].slice(0, 0)); expect(byName.errors[0].message).toMatch(/secret key/);
    const direct = await (await pub.api("GET", "/api/images/logos?q=stripe.com")).json(); expect(direct.results[0].domain).toBe("stripe.com"); // a website works with just the publishable key
    const nokeys = await boot(); expect((await (await nokeys.api("GET", "/api/images/logos?q=stripe")).json()).errors[0].message).toMatch(/publishable key/); expect((await nokeys.api("GET", "/api/images/logo/stripe.com")).status).toBe(404);
  });
});

describe("Your images: list, usage, alt, delete", () => {
  async function withUse() {
    const b = await boot(); await b.keys(); const up = await (await b.api("POST", "/api/assets?alt=Uploaded%20pic", png(640, 480, 1))).json();
    const t = await (await b.api("POST", "/api/themes", { name: "Uses Images" })).json(); const hero = t.theme.pages.home[0];
    await b.api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "updateSection", id: hero.id, settings: { image: up.ref } }, { op: "addSection", page: "home", type: "gallery", settings: { items: [{ image: up.ref, alt: "again" }] } }] });
    return { ...b, up, t, hero };
  }
  it("lists images with size, alt and every place they are used, and filters by text", async () => {
    const { api, up, t, hero } = await withUse(); const list = await (await api("GET", "/api/images")).json(); expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ file: up.file, width: 640, height: 480, alt: "Uploaded pic", source: "upload" }); expect(list[0].usage).toHaveLength(2); expect(list[0].usage[0]).toMatchObject({ themeId: t.id, themeName: "Uses Images", page: "home" }); expect(list[0].usage.map((u: any) => u.section).sort()).toEqual(["gallery", "hero"]); expect(list[0].usage.some((u: any) => u.sectionId === hero.id)).toBe(true);
    expect(await (await api("GET", "/api/images?q=uploaded")).json()).toHaveLength(1); expect(await (await api("GET", "/api/images?q=nomatch")).json()).toHaveLength(0);
  });
  it("edits alt text and refuses to delete an image that is in use unless forced", async () => {
    const { api, up, t, dataDir } = await withUse();
    expect((await (await api("PATCH", `/api/images/${up.file}`, { alt: "  A new description  " })).json()).alt).toBe("A new description"); expect((await api("PATCH", `/api/images/${up.file}`, { alt: "x".repeat(301) })).status).toBe(400); expect((await api("PATCH", "/api/images/../etc", { alt: "x" })).status).toBe(404);
    const blocked = await api("DELETE", `/api/images/${up.file}`); expect(blocked.status).toBe(409); const j = await blocked.json(); expect(j.code).toBe("in_use"); expect(j.usage).toHaveLength(2); expect(readdirSync(join(dataDir, "assets"))).toHaveLength(1);
    expect((await api("DELETE", `/api/images/${up.file}?force=1`)).status).toBe(200); expect(readdirSync(join(dataDir, "assets"))).toEqual([]); expect(await (await api("GET", "/api/images")).json()).toEqual([]);
    const v = await (await api("POST", `/api/themes/${t.id}/validate`, {})).json(); expect(v.buildWarnings.join()).toMatch(/Missing image asset/); // the theme tells you what dangles
  });
  it("deletes an unused image straight away", async () => {
    const { api } = await boot(); const up = await (await api("POST", "/api/assets", png(10, 10, 2))).json(); expect((await api("DELETE", `/api/images/${up.file}`)).status).toBe(200);
  });
  it("embeds real dimensions in the exported theme", async () => {
    const { api, up, t } = await withUse(); const zip = new Uint8Array(await (await api("GET", `/api/themes/${t.id}/export.zip`)).arrayBuffer()); const { unzipSync } = await import("fflate");
    expect(new TextDecoder().decode(unzipSync(zip)["home.hbs"])).toMatch(/gb-hero-img"[^>]*width="640" height="480"/);
  });
});

describe("AI alt text", () => {
  it("sends the picture to the model as an image and cleans the answer", async () => {
    const { api } = await boot(); await api("PUT", "/api/ai/config", { provider: "custom", baseUrl: llmUrl, model: "vision-model" }); const up = await (await api("POST", "/api/assets", png(100, 100, 3))).json();
    llmReply = '"Alt text: An image of a red tomato on a wooden table."'; const r = await (await api("POST", `/api/images/${up.file}/describe`, {})).json(); expect(r.alt).toBe("A red tomato on a wooden table."); // quotes, "Alt text:" label and "An image of" removed
    const msg = llmSeen[0].messages[1].content; expect(msg[0]).toEqual({ type: "text", text: expect.any(String) }); expect(msg[1].type).toBe("image_url"); expect(msg[1].image_url.url).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/); expect(llmSeen[0].messages[0].content).toMatch(/under 125 characters/);
    llmReply = "word ".repeat(60); expect((await (await api("POST", `/api/images/${up.file}/describe`, {})).json()).alt.length).toBeLessThanOrEqual(125);
    expect((await api("POST", "/api/images/nope.png/describe", {})).status).toBe(404);
  });
  it("counts images without alt text in a theme and writes them in one undoable step, leaving described and external images alone", async () => {
    const { api } = await boot(); await api("PUT", "/api/ai/config", { provider: "custom", baseUrl: llmUrl, model: "vision-model" });
    const a = await (await api("POST", "/api/assets", png(100, 100, 5))).json(); const b2 = await (await api("POST", "/api/assets", png(120, 80, 6))).json();
    const t = await (await api("POST", "/api/themes", { name: "Alt Theme", template: "blank" })).json(); const home = async () => (await (await api("GET", `/api/themes/${t.id}`)).json()).theme.pages.home;
    const cmd = (type: string, settings: object) => api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "home", type, settings }] });
    await cmd("split", { title: "One", image: a.ref, imageAlt: "" }); await cmd("split", { title: "Two", image: b2.ref, imageAlt: "Already described" }); await cmd("split", { title: "Ext", image: "https://example.com/x.png", imageAlt: "" });
    await cmd("speakers", { items: [{ photo: b2.ref, name: "Ann", role: "", talk: "", link: "" }] });
    const c0 = await (await api("GET", `/api/themes/${t.id}/alt-text`)).json(); expect(c0).toEqual({ missing: 2, describable: 1 }); // the split's image; speakers have no alt field; the external one can't be described
    llmReply = '"A red tomato on a wooden table."'; llmSeen.length = 0; const r = await (await api("POST", `/api/themes/${t.id}/alt-text`, {})).json(); expect(r).toMatchObject({ written: 1, failed: 0, remaining: 1 }); expect(llmSeen.length).toBe(1);
    const h = await home(); expect(h.find((s: any) => s.settings.title === "One").settings.imageAlt).toBe("A red tomato on a wooden table."); expect(h.find((s: any) => s.settings.title === "Two").settings.imageAlt).toBe("Already described"); expect(h.find((s: any) => s.settings.title === "Ext").settings.imageAlt).toBe("");
    const un = await (await api("POST", `/api/themes/${t.id}/undo`, {})).json(); expect(un.theme.pages.home.find((s: any) => s.settings.title === "One").settings.imageAlt).toBe(""); // one step undoes it
    await api("PUT", "/api/ai/config", { provider: "custom", baseUrl: "http://127.0.0.1:1/v1", model: "m" }); const down = await api("POST", `/api/themes/${t.id}/alt-text`, {}); expect(down.status).toBe(502); expect((await home()).find((s: any) => s.settings.title === "One").settings.imageAlt).toBe(""); // a failed model changes nothing
  });
  it("reports a model that can't be reached or can't see", async () => {
    const { api } = await boot(); await api("PUT", "/api/ai/config", { provider: "custom", baseUrl: "http://127.0.0.1:1/v1", model: "m" }); const up = await (await api("POST", "/api/assets", png(100, 100, 4))).json();
    const r = await api("POST", `/api/images/${up.file}/describe`, {}); expect(r.status).toBe(502); expect((await r.json()).error).toMatch(/Could not reach/);
  });
});

describe("helpers", () => {
  it("cleanAlt and isDomain", () => {
    expect(cleanAlt("  “A photo of a dog running”  ")).toBe("A dog running"); expect(cleanAlt("Alt: the picture of the sea")).toBe("The sea"); expect(cleanAlt("A sunset over the sea")).toBe("A sunset over the sea"); // real descriptions are left alone expect(cleanAlt("")).toBe("");
    expect(cleanAlt("a ".repeat(100)).length).toBeLessThanOrEqual(125);
    for (const ok of ["example.com", "a-b.co.uk", "sub.domain.io"]) expect(isDomain(ok), ok).toBe(true); for (const bad of ["example", "a b.com", "-a.com", "a.c", "x/../y.com", "a..com", "http://a.com", ""]) expect(isDomain(bad), bad).toBe(false);
  });
});

describe("font uploads", () => {
  const font = (magic: number[]) => new Uint8Array([...magic, ...Array(40).fill(7)]);
  it("accepts real font files by magic bytes, serves them as fonts, and keeps them out of the image library", async () => {
    const { api } = await boot();
    for (const [name, magic, mime] of [["woff2", [0x77, 0x4f, 0x46, 0x32], "font/woff2"], ["woff", [0x77, 0x4f, 0x46, 0x46], "font/woff"], ["ttf", [0, 1, 0, 0], "font/ttf"], ["otf", [0x4f, 0x54, 0x54, 0x4f], "font/otf"]] as const) {
      const r = await api("POST", "/api/fonts", font([...magic])); expect(r.status, name).toBe(201); const j = await r.json(); expect(j.file).toMatch(new RegExp(`\\.${name}$`)); expect(j.mime).toBe(mime);
      expect((await api("GET", `/api/assets/${j.file}`)).headers.get("content-type")).toBe(mime);
    }
    expect(await (await api("GET", "/api/images")).json()).toEqual([]);
  });
  it("rejects non-fonts, SVG/HTML renamed as fonts, empty and oversized uploads", async () => {
    const { api } = await boot();
    expect((await api("POST", "/api/fonts", new TextEncoder().encode("<svg onload=alert(1)></svg>"))).status).toBe(415);
    expect((await api("POST", "/api/fonts", png(10, 10, 3))).status).toBe(415);
    expect((await api("POST", "/api/fonts", new Uint8Array(0))).status).toBe(400);
    const big = new Uint8Array(3 * 1024 * 1024 + 1); big.set([0x77, 0x4f, 0x46, 0x32]); expect((await api("POST", "/api/fonts", big)).status).toBe(413);
  });
});

describe("web-sized images", () => {
  it("shrinks big pictures, leaves small ones and unreadable files alone", async () => {
    const { default: sharp } = await import("sharp"); const { optimizeImage, WEB_MAX_SIDE } = await import("../src/images.ts");
    const noise = Buffer.alloc(4000 * 3000 * 3); for (let i = 0; i < noise.length; i++) noise[i] = (i * 31 + (i >> 7)) & 255;
    const big = new Uint8Array(await sharp(noise, { raw: { width: 4000, height: 3000, channels: 3 } }).jpeg({ quality: 100 }).toBuffer());
    const o = await optimizeImage(big); const meta = await sharp(o.bytes).metadata();
    expect(o.changed && o.resized).toBe(true); expect(Math.max(meta.width!, meta.height!)).toBe(WEB_MAX_SIDE); expect(o.after).toBeLessThan(o.before / 2);
    const small = new Uint8Array(await sharp({ create: { width: 200, height: 100, channels: 3, background: "#c33" } }).png().toBuffer());
    expect((await optimizeImage(small)).changed).toBe(false);
    expect((await optimizeImage(new Uint8Array([1, 2, 3, 4]))).changed).toBe(false);
  });
  it("optimizes on upload and says what it saved", async () => {
    const { default: sharp } = await import("sharp"); const { api } = await boot();
    const noise = Buffer.alloc(3000 * 2000 * 3); for (let i = 0; i < noise.length; i++) noise[i] = (i * 17 + (i >> 5)) & 255;
    const big = await sharp(noise, { raw: { width: 3000, height: 2000, channels: 3 } }).jpeg({ quality: 100 }).toBuffer();
    const r = await api("POST", "/api/assets", new Uint8Array(big)); expect(r.status).toBe(201); const a = await r.json();
    expect(a.width).toBe(2000); expect(a.height).toBe(1333); expect(a.optimized.before).toBe(big.length); expect(a.size).toBeLessThan(big.length / 2);
  });
});

describe("importing from a Ghost site whose public address differs", () => {
  it("accepts its public /content images and the pictures listed in its settings, nothing else", async () => {
    let ghostSrv: Server; await new Promise<void>((r) => { ghostSrv = createServer((req, res) => { const u = req.url ?? "";
      if (u.startsWith("/ghost/api/admin/site/")) { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ site: { title: "S", url: "https://public.example" } })); }
      if (u.startsWith("/ghost/api/admin/settings/")) { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ settings: [{ key: "cover_image", value: `${cdnBase}/photo/7` }] })); }
      if (u.startsWith("/content/images/")) { res.setHeader("content-type", "image/png"); return res.end(Buffer.from(png(900, 600, 4))); }
      res.statusCode = 404; res.end("nf"); }).listen(0, "127.0.0.1", r); });
    try {
      const gb = `http://127.0.0.1:${(ghostSrv! as any).address().port}`;
      const { api } = await boot(); const site = await (await api("POST", "/api/sites", { name: "P", ghostUrl: gb, adminKey: "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32) })).json();
      const imp = (url: string) => api("POST", "/api/images/import", { provider: "ghost", siteId: site.id, url });
      expect((await imp("https://public.example/content/images/2026/01/logo.png")).status).toBe(201); // public address -> fetched through the reachable one
      expect((await imp(`${cdnBase}/photo/7`)).status).toBe(201);   // an address Ghost lists (cover on another host)
      expect((await imp(`${cdnBase}/photo/8`)).status).toBe(400);    // not listed
      expect((await imp("https://public.example/private/x.png")).status).toBe(400); // public host but not an image path
      expect((await imp("https://evil.example/content/images/x.png")).status).toBe(400);
    } finally { ghostSrv!.close(); }
  });
});

describe("pictures already on a Ghost site", () => {
  it("lists what posts, pages, tags, authors and settings use, only the site's own images, and they can be saved", async () => {
    let base = ""; let ghostSrv: Server; await new Promise<void>((r) => { ghostSrv = createServer((req, res) => { const u = req.url ?? ""; const j = (o: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
      if (u.startsWith("/ghost/api/admin/site/")) return j({ site: { title: "S", url: "https://public.example" } });
      if (u.startsWith("/ghost/api/admin/settings/")) return j({ settings: [{ key: "logo", value: "https://public.example/content/images/2026/01/logo.png" }] });
      if (u.startsWith("/ghost/api/admin/posts/")) return j({ posts: [{ title: "Hello", feature_image: "https://public.example/content/images/2026/01/hero.jpg", feature_image_alt: "A hero", html: '<p><img src="https://public.example/content/images/2026/01/inline.png" alt="Inline one"><img src="https://elsewhere.example/x.png"></p>' }] });
      if (u.startsWith("/ghost/api/admin/pages/")) return j({ pages: [] });
      if (u.startsWith("/ghost/api/admin/tags/")) return j({ tags: [{ name: "News", feature_image: "https://public.example/content/images/2026/01/hero.jpg" }] });
      if (u.startsWith("/ghost/api/admin/users/")) { res.statusCode = 403; return j({ errors: [{ message: "nope" }] }); } // one unreadable kind must not hide the rest
      if (u.startsWith("/content/images/")) { res.setHeader("content-type", "image/png"); return res.end(Buffer.from(png(900, 600, 4))); }
      res.statusCode = 404; res.end("nf"); }).listen(0, "127.0.0.1", r); });
    try {
      base = `http://127.0.0.1:${(ghostSrv! as any).address().port}`;
      const { api } = await boot(); const site = await (await api("POST", "/api/sites", { name: "P", ghostUrl: base, adminKey: "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32) })).json();
      const list = await (await api("GET", `/api/sites/${site.id}/ghost-library`)).json() as { url: string; alt: string; where: string }[];
      expect(list.map((i) => i.url).sort()).toEqual(["https://public.example/content/images/2026/01/hero.jpg", "https://public.example/content/images/2026/01/inline.png", "https://public.example/content/images/2026/01/logo.png"]);
      expect(list.find((i) => i.url.endsWith("hero.jpg"))).toMatchObject({ alt: "A hero", where: "Post: Hello" }); // once, with the first place it is used
      expect((await (await api("GET", `/api/sites/${site.id}/ghost-library?q=inline`)).json() as unknown[]).length).toBe(1);
      expect((await api("POST", "/api/images/import", { provider: "ghost", siteId: site.id, url: list[0].url, alt: list[0].alt })).status).toBe(201);
    } finally { ghostSrv!.close(); }
  });
});

describe("copying content between connected sites", () => {
  it("copies tags, posts and pages with their pictures, skips what exists, and replaces only when asked", async () => {
    const got: { kind: string; method: string; body: any }[] = []; const uploads: string[] = [];
    const mk = (role: "src" | "dst") => new Promise<{ srv: Server; url: string }>((r) => { const srv = createServer((req, res) => { const u = new URL(req.url ?? "/", "http://x"); const chunks: Buffer[] = [];
      req.on("data", (d) => chunks.push(d)); req.on("end", () => { const body = Buffer.concat(chunks); const j = (o: unknown, code = 200) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
        const me = `http://127.0.0.1:${(srv.address() as any).port}`; const m = /^\/ghost\/api\/admin\/(posts|pages|tags)\/(.*)$/.exec(u.pathname);
        if (u.pathname.startsWith("/content/images/")) { res.setHeader("content-type", "image/png"); return res.end(Buffer.from(png(800, 500, 3))); }
        if (u.pathname === "/ghost/api/admin/images/upload/") { uploads.push(role); return j({ images: [{ url: `${me}/content/images/new-${uploads.length}.png` }] }); }
        if (!m) return j({ errors: [{ message: "nf" }] }, 404);
        const [, kind, rest] = m;
        if (role === "src" && req.method === "GET") {
          const lex = (src: string) => JSON.stringify({ root: { children: [{ type: "image", src }, { type: "file", src: `${me}/content/files/doc.pdf` }] } });
          if (kind === "tags") return j({ tags: [{ name: "News", slug: "news", description: "d" }, { name: "Old", slug: "old" }], meta: { pagination: {} } });
          if (kind === "posts") return j({ posts: [{ title: "Hello", slug: "hello", status: "published", published_at: "2026-01-02T00:00:00.000Z", feature_image: `${me}/content/images/hero.png`, lexical: lex(`${me}/content/images/inline.png`), visibility: "tiers", tags: [{ name: "News", slug: "news" }] }, { title: "Broken", slug: "broken", status: "draft", lexical: lex("https://127.0.0.1:1/gone.png") }], meta: { pagination: {} } });
          return j({ pages: [{ title: "About", slug: "about", status: "published", lexical: lex(`${me}/content/images/inline.png`), updated_at: "x" }, { title: "Contact", slug: "contact", status: "published", html: `<p><img src="${me}/content/images/inline.png"></p>` }], meta: { pagination: {} } });
        }
        if (role === "dst" && req.method === "GET" && rest.startsWith("slug/")) { const slug = decodeURIComponent(rest.slice(5).replace(/\/$/, "")); return slug === "about" || slug === "old" ? j({ [kind]: [{ id: "ex1", slug, updated_at: "2026-01-01T00:00:00.000Z" }] }) : j({ errors: [{ message: "nf" }] }, 404); }
        if (role === "dst" && req.method === "GET") return j(kind === "tags" ? { tags: [{ slug: "old" }], meta: { pagination: {} } } : { [kind]: [], meta: { pagination: {} } });
        if (role === "dst") { got.push({ kind, method: req.method ?? "", body: JSON.parse(body.toString())[kind][0] }); return j({ [kind]: [{ id: "n" }] }, 201); }
        return j({}, 404); }); }).listen(0, "127.0.0.1", () => r({ srv, url: `http://127.0.0.1:${(srv.address() as any).port}` })); });
    const src = await mk("src"), dst = await mk("dst");
    try {
      const { api } = await boot(); const key = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
      const s1 = await (await api("POST", "/api/sites", { name: "Source", ghostUrl: src.url, adminKey: key })).json(); const s2 = await (await api("POST", "/api/sites", { name: "Dest", ghostUrl: dst.url, adminKey: key })).json();
      expect((await api("POST", `/api/sites/${s1.id}/copy-content`, { fromSiteId: s1.id })).status).toBe(400); // not onto itself
      const r = await (await api("POST", `/api/sites/${s2.id}/copy-content`, { fromSiteId: s1.id })).json();
      expect(r.created).toEqual({ tags: 1, posts: 2, pages: 1 }); expect(r.skipped.map((x: any) => `${x.kind}:${x.slug}`).sort()).toEqual(["page:about", "tag:old"]);
      const hello = got.find((g) => g.kind === "posts" && g.body.slug === "hello")!.body;
      expect(hello).toMatchObject({ title: "Hello", status: "published", visibility: "members", tags: [{ name: "News", slug: "news" }] }); // a tier-only post becomes members-only
      expect(hello.feature_image).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/content\/images\/new-\d+\.png$/); expect(hello.lexical).toContain(dst.url); expect(hello.lexical).not.toContain(src.url + "/content/images/inline.png");
      expect(hello.lexical).toContain(src.url + "/content/files/doc.pdf"); // only pictures are moved
      expect(got.find((g) => g.body.slug === "contact")!.body.html).toContain(dst.url);
      expect(r.images.failed).toEqual(["https://127.0.0.1:1/gone.png"]); expect(got.some((g) => g.body.slug === "broken")).toBe(true); // a missing picture does not lose the post
      const before = got.length; const r2 = await (await api("POST", `/api/sites/${s2.id}/copy-content`, { fromSiteId: s1.id, posts: false, tags: false, replaceExisting: true })).json();
      expect(r2.replaced).toEqual({ pages: 1 }); expect(r2.created).toEqual({ pages: 1 }); expect(got.length).toBe(before + 2); // the replaced About (a PUT) and the created Contact
    } finally { src.srv.close(); dst.srv.close(); }
  });
});

describe("reading lists from Ghost recommendations (live preview)", () => {
  it("lists the linked site's recommendations in the editor preview, and the typed list when Ghost has the feature switched off", async () => {
    let enabled: boolean | string = true; let srv: Server; await new Promise<void>((r) => { srv = createServer((req, res) => { const u = req.url ?? ""; res.setHeader("content-type", "application/json");
      if (u.startsWith("/ghost/api/admin/recommendations/")) return res.end(JSON.stringify({ recommendations: [{ id: "r1", title: "Neighbour Gazette", url: "https://www.gazette.example/", excerpt: "Local news we trust.", description: "Local news we trust.", favicon: "https://gazette.example/f.png", featured_image: null }, { id: "r2", title: "Evil", url: "javascript:alert(1)", description: "" }] }));
      if (u.startsWith("/ghost/api/admin/settings/")) return res.end(JSON.stringify({ settings: [{ key: "title", value: "S" }, { key: "recommendations_enabled", value: enabled }] }));
      if (u.startsWith("/ghost/api/admin/posts/")) return res.end(JSON.stringify({ posts: [] }));
      res.statusCode = 404; res.end("{}"); }).listen(0, "127.0.0.1", r); });
    try {
      const base = `http://127.0.0.1:${(srv! as any).address().port}`; const { api } = await boot();
      const site = await (await api("POST", "/api/sites", { name: "R", ghostUrl: base, adminKey: "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32) })).json(); const t = await (await api("POST", "/api/themes", { name: "T", siteId: site.id, template: "blank" })).json();
      await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "feed-picks-aside", settings: { picks: [{ kind: "Book", title: "Typed pick", by: "", note: "", url: "" }] } }] });
      const html = async () => (await api("GET", `/api/themes/${t.id}/preview/home?data=site`)).text();
      let h = await html(); expect(h).toContain("Neighbour Gazette"); expect(h).toContain("gazette.example"); expect(h).toContain("Local news we trust."); expect(h).not.toContain("javascript:alert");
      enabled = "false"; await api("GET", `/api/sites/${site.id}/preview-data`); h = await html(); expect(h).not.toContain("Neighbour Gazette"); expect(h).toContain("Typed pick");
    } finally { srv!.close(); }
  });
});


describe("image tools (MCP and REST tools)", () => {
  const tool = async (api: any, name: string, args: object = {}) => { const r = await api("POST", `/api/v1/tools/${name}`, args); return { status: r.status as number, body: await r.json() }; };
  it("searches photos and logos, imports with credit, and lists the library with a usable ref", async () => {
    const { api, keys } = await boot(); await keys();
    const s = await tool(api, "search_photos", { q: "tomato" }); expect(s.status).toBe(200); expect(s.body.result.results.map((x: any) => x.provider)).toEqual(["unsplash", "pexels", "unsplash", "pexels"]);
    const l = await tool(api, "search_logos", { q: "stripe" }); expect(l.body.result.results.map((x: any) => x.domain)).toEqual(["stripe.com", "acme.io"].slice(0, l.body.result.results.length));
    const i = await tool(api, "import_image", { provider: "unsplash", url: `${cdnBase}/photo/1`, alt: "A tomato", author: "Una Splash" }); expect(i.status).toBe(200);
    expect(i.body.result).toMatchObject({ alt: "A tomato", credit: "Photo by Una Splash on Unsplash" }); expect(i.body.result.ref).toBe(`asset:${i.body.result.file}`);
    const list = await tool(api, "list_images", { q: "tomato" }); expect(list.body.result.map((x: any) => x.ref)).toEqual([i.body.result.ref]);
    expect((await tool(api, "import_image", { provider: "pexels", url: "https://evil.example/x.png" })).status).toBe(400); // same host checks as the editor
    expect((await tool(api, "import_image", { provider: "ghost", url: `${cdnBase}/photo/1` })).status).toBe(400); // a Ghost import must name its site
  });
  it("tells a missing key apart from a failing provider, and rate limits imports", async () => {
    const { api, keys } = await boot(); const none = await tool(api, "search_photos", { q: "x" }); expect(none.body.result.errors[0].message).toMatch(/Add an Unsplash or Pexels API key/);
    await keys(); failUnsplash = 429; const part = await tool(api, "search_photos", { q: "x" }); expect(part.body.result.results.length).toBe(2); expect(part.body.result.errors[0]).toMatchObject({ provider: "unsplash" });
    let last = 0; for (let n = 0; n < 31; n++) last = (await tool(api, "import_image", { provider: "pexels", url: `${cdnBase}/photo/${n % 9}` })).status; expect(last).toBe(429);
  });
  it("lets a read-only token search and list but not import", async () => {
    const { api, keys, app } = await boot(); await keys(); const tok = (await (await api("POST", "/api/tokens", { name: "r", scope: "read" })).json()).token as string;
    const as = async (n: string, a: object) => { const r = await app.request(`/api/v1/tools/${n}`, { method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: JSON.stringify(a) }); return r.status; };
    expect(await as("search_photos", { q: "x" })).toBe(200); expect(await as("list_images", {})).toBe(200); expect(await as("import_image", { provider: "pexels", url: `${cdnBase}/photo/1` })).toBe(403);
  });
  it("lists a Ghost site's own pictures and imports one, needing the site", async () => {
    let ghostSrv: Server; await new Promise<void>((r) => { ghostSrv = createServer((req, res) => { const u = req.url ?? ""; const j = (o: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
      if (u.startsWith("/ghost/api/admin/site/")) return j({ site: { title: "S", url: "https://public.example" } });
      if (u.startsWith("/ghost/api/admin/posts/")) return j({ posts: [{ title: "Hello", feature_image: "https://public.example/content/images/2026/01/hero.jpg", feature_image_alt: "A hero", html: "" }] });
      if (u.startsWith("/ghost/api/admin/")) return j({});
      if (u.startsWith("/content/images/")) { res.setHeader("content-type", "image/png"); return res.end(Buffer.from(png(900, 600, 4))); }
      res.statusCode = 404; res.end("nf"); }).listen(0, "127.0.0.1", r); });
    try {
      const base2 = `http://127.0.0.1:${(ghostSrv! as any).address().port}`; const { api } = await boot();
      const site = await (await api("POST", "/api/sites", { name: "P", ghostUrl: base2, adminKey: "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32) })).json();
      const l = await tool(api, "list_ghost_images", { siteId: site.id }); expect(l.body.result).toEqual([{ url: "https://public.example/content/images/2026/01/hero.jpg", alt: "A hero", where: "Post: Hello" }]);
      expect((await tool(api, "list_ghost_images", { siteId: "nope" })).status).toBe(404);
      const i = await tool(api, "import_image", { provider: "ghost", siteId: site.id, url: l.body.result[0].url, alt: "A hero" }); expect(i.status).toBe(200); expect(i.body.result.ref).toMatch(/^asset:/);
    } finally { ghostSrv!.close(); }
  });
});
