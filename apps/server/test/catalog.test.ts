import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { strToU8, unzipSync, zipSync } from "fflate";
import { buildTheme, createTheme } from "@ghost-editor/core";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { downloadRepoZip, unpackTheme } from "../src/catalog.ts";

const themeFiles = () => { const o: Record<string, Uint8Array> = {}; for (const [k, v] of buildTheme(createTheme("Fixture", "fixture")).files) o[k] = typeof v === "string" ? strToU8(v) : v; return o; };
/** A GitHub-style archive: everything under "<repo>-main/", plus junk that must be dropped. */
const githubZip = (extra: Record<string, Uint8Array> = {}, wrap = "Source-main/") => {
  const o: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries({ ...themeFiles(), ".github/workflows/ci.yml": strToU8("x"), "node_modules/a/index.js": strToU8("x"), ".gitignore": strToU8("x"), ...extra })) o[wrap + k] = v;
  return zipSync(o);
};

// ---- mock Ghost to receive the deploy ----
const got: { method?: string; url?: string; zipNames?: string[] }[] = []; let mock: Server; let mockUrl = "";
beforeAll(async () => {
  mock = createServer(async (req, res) => {
    const ch: Buffer[] = []; for await (const c of req) ch.push(c as Buffer); const body = Buffer.concat(ch);
    const rec: any = { method: req.method, url: req.url };
    if (req.url?.includes("/themes/upload")) { const i = body.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04])); try { rec.zipNames = Object.keys(unzipSync(new Uint8Array(body.subarray(i, body.lastIndexOf(Buffer.from("\r\n--")))))); } catch { rec.zipNames = []; } }
    got.push(rec); res.setHeader("content-type", "application/json");
    if (req.method === "GET" && req.url?.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "source", active: true }] }));
    res.end("{}");
  });
  await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r)); mockUrl = `http://127.0.0.1:${(mock.address() as any).port}`;
});
afterAll(() => { mock.close(); });

async function boot(fetchCatalog: (r: string) => Promise<Uint8Array>) {
  const app = createApp({ db: openDb(":memory:"), kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-cat-")), fetchCatalog });
  let cookie = "";
  const req = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: { ...(cookie ? { cookie, "x-gb-csrf": "1" } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res;
  };
  await req("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  return req;
}

describe("catalog import", () => {
  it("imports a GitHub-style archive: unwraps, drops junk, validates, stores", async () => {
    const req = await boot(async () => githubZip());
    const cat = await (await req("GET", "/api/catalog")).json(); expect(cat.map((c: any) => c.repo)).toContain("Source"); expect(cat[0].imported).toBe(false);
    const r = await req("POST", "/api/catalog/Source/import", {}); expect(r.status).toBe(201);
    const t = await r.json(); expect(t).toMatchObject({ source: "Source", slug: "fixture" });
    expect((await (await req("GET", "/api/catalog")).json())[0].imported).toBe(true);
    const files = unzipSync(new Uint8Array(await (await req("GET", `/api/raw-themes/${t.id}/export.zip`)).arrayBuffer()));
    expect(Object.keys(files)).toContain("package.json"); expect(Object.keys(files)).toContain("default.hbs");
    expect(Object.keys(files).some((k) => /^(\.github|node_modules|Source-main)|\.gitignore/.test(k))).toBe(false);
  });
  it("rejects hostile or broken archives and unknown repos", async () => {
    const mk = (z: Uint8Array | (() => Uint8Array)) => boot(async () => (typeof z === "function" ? z() : z));
    expect((await (await mk(githubZip())).call(null, "POST", "/api/catalog/Evil/import", {})).status).toBe(404); // not allow-listed
    const cases: [string, Uint8Array | (() => Uint8Array), RegExp][] = [
      ["zip-slip", zipSync({ "package.json": strToU8("{}"), "../../evil.txt": strToU8("x") }), /Unsafe path/],
      ["not a zip", strToU8("hello"), /valid ZIP/],
      ["no package.json", zipSync({ "Source-main/readme.md": strToU8("x") }), /package\.json/],
      ["too many files", () => zipSync(Object.fromEntries(Array.from({ length: 3100 }, (_, i) => [`f${i}.txt`, new Uint8Array(1)]).concat([["package.json", strToU8("{}")]]))), /too large/],
      ["fails gscan", () => { const o = themeFiles(); delete o["index.hbs"]; return zipSync(Object.fromEntries(Object.entries(o).map(([k, v]) => ["Source-main/" + k, v]))); }, /failed Ghost validation/],
    ];
    for (const [name, z, msg] of cases) {
      const req = await mk(z); const r = await req("POST", "/api/catalog/Source/import", {});
      expect(r.status, name).toBe(422); expect((await r.json()).error, name).toMatch(msg);
      expect((await (await req("GET", "/api/raw-themes")).json()).length, name).toBe(0); // nothing stored
    }
  });
  it("deploys an imported theme as-is through the same pipeline", async () => {
    const req = await boot(async () => githubZip());
    const t = await (await req("POST", "/api/catalog/Source/import", {})).json();
    const site = await (await req("POST", "/api/sites", { name: "S", ghostUrl: mockUrl, adminKey: "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32) })).json();
    got.length = 0;
    expect((await req("POST", `/api/raw-themes/${t.id}/deploy`, { siteId: site.id })).status).toBe(409); // live theme needs confirmation
    const d = await (await req("POST", `/api/raw-themes/${t.id}/deploy`, { siteId: site.id, confirmReplace: true })).json();
    expect(d.status).toBe("done");
    expect(d.steps.map((s: any) => s.status)).toEqual(["skipped", "skipped", "done", "done", "done", "skipped", "skipped", "skipped"]);
    expect(got.find((g) => g.url?.includes("/themes/upload"))?.zipNames).toContain("package.json");
    expect(got.some((g) => g.method === "PUT" && g.url?.includes("/themes/fixture/activate"))).toBe(true);
    expect((await req("DELETE", `/api/raw-themes/${t.id}`)).status).toBe(200); expect((await req("GET", `/api/raw-themes/${t.id}/export.zip`)).status).toBe(404);
  });
});

describe("downloader limits", () => {
  const resp = (body: Uint8Array, headers: Record<string, string> = {}, status = 200) => async () => new Response(body as BodyInit, { status, headers });
  it("enforces the allow-list, status and size caps", async () => {
    await expect(downloadRepoZip("NotInCatalog", "http://x", resp(new Uint8Array(1)) as any)).rejects.toThrow(/not in the catalog/);
    await expect(downloadRepoZip("Source", "http://x", resp(new Uint8Array(1), {}, 404) as any)).rejects.toThrow(/Download failed \(404\)/);
    await expect(downloadRepoZip("Source", "http://x", resp(new Uint8Array(10), { "content-length": String(30 * 1024 * 1024) }) as any)).rejects.toThrow(/too large/);
    await expect(downloadRepoZip("Source", "http://x", resp(new Uint8Array(26 * 1024 * 1024)) as any)).rejects.toThrow(/too large/); // no/lying content-length
    expect((await downloadRepoZip("Source", "http://x/", resp(new Uint8Array([1, 2, 3])) as any)).length).toBe(3);
  });
  it("unpackTheme keeps an unwrapped theme as is", () => {
    const f = unpackTheme(zipSync({ "package.json": strToU8('{"name":"a"}'), "assets/x.css": strToU8("a{}") }));
    expect([...f.keys()].sort()).toEqual(["assets/x.css", "package.json"]);
  });
});
