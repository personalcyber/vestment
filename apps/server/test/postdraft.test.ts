import { describe, it, expect } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { cleanExcerpt, cleanPostHtml, findPlaceholders, parsePostDraft, buildPostPrompt, EXCERPT_MAX } from "../src/postDraft.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);

describe("post creator: reading and cleaning the model's draft", () => {
  it("finds placeholders of every kind with their notes", () => {
    const ph = findPlaceholders("<p>[IMAGE: ripe tomatoes]</p><p>text</p><p>[VIDEO]</p><p>[CALLOUT: add the real price]</p><p>[NOTAKIND: x]</p>");
    expect(ph).toEqual([{ kind: "IMAGE", note: "ripe tomatoes" }, { kind: "VIDEO", note: "" }, { kind: "CALLOUT", note: "add the real price" }]);
  });
  it("keeps a small set of tags, drops scripts, styles, event handlers and unsafe links", () => {
    const out = cleanPostHtml('<h1 onclick="x()">T</h1><p style="c:red">Hi <b>there</b> <a href="javascript:alert(1)">bad</a> <a href="https://ok.example/x" target="_blank">good</a></p><script>alert(1)</script><iframe src="//evil"></iframe><div>plain</div><!-- c -->');
    expect(out).toBe('<h2>T</h2><p>Hi <strong>there</strong> <a>bad</a> <a href="https://ok.example/x">good</a></p>plain');
    expect(out).not.toMatch(/script|onclick|style|iframe|javascript/i);
  });
  it("parses JSON inside a code fence with chatter around it, and keeps the excerpt within Ghost's limit", () => {
    const d = parsePostDraft('Here you go:\n```json\n' + JSON.stringify({ title: "Growing tomatoes", excerpt: "x ".repeat(400), html: "<p>Intro.</p><p>[IMAGE: a vine]</p><p>[VIDEO: pruning demo]</p>" }) + "\n```");
    expect(d.title).toBe("Growing tomatoes"); expect(d.excerpt.length).toBeLessThanOrEqual(EXCERPT_MAX); expect(d.placeholders.map((p) => p.kind)).toEqual(["IMAGE", "VIDEO"]);
  });
  it("adds a featured-image placeholder when the model left none, and wraps a plain-text body in paragraphs", () => {
    const d = parsePostDraft(JSON.stringify({ title: "Plain", excerpt: "Short.", html: "First paragraph.\n\nSecond one." }));
    expect(d.html).toBe("<p>First paragraph.</p>\n<p>[IMAGE: featured image for “Plain”]</p>\n<p>Second one.</p>"); expect(d.placeholders).toHaveLength(1);
  });
  it("refuses an answer with no title or body", () => {
    expect(() => parsePostDraft("I cannot help with that")).toThrow(/title and body/); expect(() => parsePostDraft(JSON.stringify({ title: "T", html: "" }))).toThrow(/title and body/);
    expect(cleanExcerpt("“Quoted teaser.”")).toBe("Quoted teaser.");
  });
  it("asks for placeholders, a limited set of tags and no invented facts", () => {
    const { system, user } = buildPostPrompt({ brief: "A post about soil", length: "short", siteTitle: "Garden Notes" });
    expect(system).toMatch(/\[KIND: /); expect(system).toMatch(/IMAGE, GALLERY, VIDEO/); expect(system).toMatch(/Do not invent facts/); expect(user).toContain("Garden Notes");
  });
});

describe("post creator: the API only ever creates drafts", () => {
  const modelReply = { title: "Soil basics", excerpt: "How to read your soil.", html: "<p>Start here.</p><p>[IMAGE: soil in hand]</p><p>[EMBED: soil test video]</p>" };
  async function setup() {
    const created: any[] = []; let saveAs = "draft";
    const ghost: Server = createServer((req, res) => { const ch: Buffer[] = []; req.on("data", (d) => ch.push(d)); req.on("end", () => { res.setHeader("content-type", "application/json"); const p = (req.url ?? "").split("?")[0].replace("/ghost/api/admin", "");
      if (p === "/site/") return res.end(JSON.stringify({ site: { title: "Garden Notes" } }));
      if (p === "/posts/" && req.method === "POST") { const body = JSON.parse(Buffer.concat(ch).toString()); created.push({ url: req.url, body }); const post = body.posts[0]; res.statusCode = 201; return res.end(JSON.stringify({ posts: [{ id: "new1", title: post.title, status: saveAs }] })); }
      res.statusCode = 404; res.end(JSON.stringify({ errors: [{ message: "nf" }] })); }); });
    const asked: any[] = []; const llm: Server = createServer((req, res) => { const ch: Buffer[] = []; req.on("data", (d) => ch.push(d)); req.on("end", () => { asked.push(JSON.parse(Buffer.concat(ch).toString())); res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: JSON.stringify(modelReply) } }] })); }); });
    for (const s of [ghost, llm]) await new Promise<void>((r) => s.listen(0, "127.0.0.1", () => r()));
    const gurl = `http://127.0.0.1:${(ghost.address() as any).port}`;
    const app = createApp({ db: openDb(":memory:"), kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-pd-")) }); let cookie = "";
    const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json"; const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
    await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await api("POST", "/api/sites", { name: "Live", ghostUrl: gurl, adminKey: KEY })).json() as any;
    await api("PUT", "/api/ai/config", { provider: "custom", baseUrl: `http://127.0.0.1:${(llm.address() as any).port}/v1`, model: "m" });
    return { api, site, created, asked, saveAs: (s: string) => { saveAs = s; }, close: () => { ghost.close(); llm.close(); } };
  }
  it("generates a draft with an excerpt and placeholders, and writes nothing to Ghost", async () => {
    const t = await setup(); try {
      const r = await (await t.api("POST", `/api/sites/${t.site.id}/post-draft/generate`, { brief: "A beginner's post about reading your soil", length: "short", tone: "friendly" })).json() as any;
      expect(r.draft).toMatchObject({ title: "Soil basics", excerpt: "How to read your soil." }); expect(r.draft.placeholders.map((p: any) => p.kind)).toEqual(["IMAGE", "EMBED"]);
      const sent = JSON.stringify(t.asked.at(-1)); expect(sent).toContain("Garden Notes"); expect(sent).toContain("friendly"); expect(t.created).toEqual([]);
      expect((await t.api("POST", `/api/sites/${t.site.id}/post-draft/generate`, { brief: "short" })).status).toBe(400);
    } finally { t.close(); }
  });
  it("saves a draft, always with status draft, no publish date and no newsletter", async () => {
    const t = await setup(); try {
      const r = await t.api("POST", `/api/sites/${t.site.id}/post-draft`, { title: "Soil basics", excerpt: "How to read your soil.", html: "<p>Hi</p><p>[IMAGE: soil]</p><script>x()</script>" });
      expect(r.status).toBe(201); const j = await r.json() as any; expect(j).toMatchObject({ id: "new1", status: "draft", placeholders: 1 }); expect(j.editUrl).toMatch(/\/ghost\/#\/editor\/post\/new1$/);
      const post = t.created[0].body.posts[0]; expect(post.status).toBe("draft"); expect(post.custom_excerpt).toBe("How to read your soil."); expect(post.html).not.toContain("script");
      for (const k of ["published_at", "newsletter", "email_segment", "tags"]) expect(post).not.toHaveProperty(k); expect(t.created[0].url).not.toMatch(/newsletter|email/);
    } finally { t.close(); }
  });
  it("refuses any attempt to publish, schedule or email, and reports it if Ghost does not keep the post as a draft", async () => {
    const t = await setup(); try {
      for (const extra of [{ status: "published" }, { publish: true }, { newsletter: "weekly" }, { published_at: "2030-01-01T00:00:00Z" }, { email_segment: "all" }]) expect((await t.api("POST", `/api/sites/${t.site.id}/post-draft`, { title: "T", html: "<p>x</p>", ...extra })).status).toBe(400);
      expect(t.created).toEqual([]);
      expect((await t.api("POST", `/api/sites/${t.site.id}/post-draft`, { title: "T", html: "<p></p>" })).status).toBe(400);
      t.saveAs("published"); const r = await t.api("POST", `/api/sites/${t.site.id}/post-draft`, { title: "T", html: "<p>x</p>" }); expect(r.status).toBe(502); expect(JSON.stringify(await r.json())).toMatch(/instead of a draft/);
    } finally { t.close(); }
  });
});
