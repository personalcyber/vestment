import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { createTheme, applyCommand, buildTheme, withManifest, zipFiles, type Files } from "@ghost-editor/core";
import { boot, setupOwner, addUser, grant, sha256 } from "./helpers.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const PNG = (() => { const b = new Uint8Array(33); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, 64); new DataView(b.buffer).setUint32(20, 48); return b; })();
const PNG_FILE = `${sha256(PNG).slice(0, 32)}.png`;
const theme = (name: string, image: string) => applyCommand(createTheme(name, name.toLowerCase().replace(/\W+/g, "-")), { op: "addSection", page: "home", type: "split", settings: { image: `asset:${image}`, title: "Imported hello" } });
/** A theme zip as the editor would have deployed it. */
const zipWith = (t: ReturnType<typeof theme>, pics: Record<string, Uint8Array>, alt = "A hill", manifest = true) => {
  const files: Files = buildTheme(t).files; for (const [f, b] of Object.entries(pics)) files.set(`assets/images/${f}`, b);
  if (manifest) withManifest(files, t, (f) => ({ alt, credit: "Someone" }));
  return zipFiles(files);
};

let mock: Server; let mockUrl = ""; const calls: string[] = []; let zips: Record<string, Uint8Array | number> = {};
beforeAll(async () => {
  mock = createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const dl = /\/themes\/([^/]+)\/download\//.exec(req.url ?? "");
    if (dl) { const z = zips[decodeURIComponent(dl[1])]; if (typeof z === "number") { res.statusCode = z; res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ errors: [{ message: "nope" }] })); } res.setHeader("content-type", "application/zip"); return res.end(Buffer.from(z as Uint8Array)); }
    res.setHeader("content-type", "application/json");
    if (req.url?.includes("/themes/") && req.method === "GET") return res.end(JSON.stringify({ themes: [{ name: "casper", active: false }, { name: "source", active: false }, ...Object.keys(zips).map((n) => ({ name: n, active: n === "mine" }))] }));
    res.end(JSON.stringify({ site: { title: "Mock", url: mockUrl }, settings: [] }));
  });
  await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r)); mockUrl = `http://127.0.0.1:${(mock.address() as any).port}`;
});
afterAll(() => { mock.close(); });
beforeEach(() => { calls.length = 0; zips = { mine: zipWith(theme("Mine", PNG_FILE), { [PNG_FILE]: PNG }), plain: zipWith(theme("Plain", PNG_FILE), { [PNG_FILE]: PNG }, "", false) }; });

async function world() {
  const b = boot(); const { c: owner } = await setupOwner(b);
  const site = (await owner.json("POST", "/api/sites", { name: "S", ghostUrl: mockUrl, adminKey: KEY })).id as string;
  return { b, owner, site };
}

describe("importing a theme installed on a mapped site", () => {
  it("lists installed themes and says which can be imported", async () => {
    const { owner, site } = await world();
    const r = await owner.json("GET", `/api/sites/${site}/themes`);
    const by = Object.fromEntries(r.themes.map((t: any) => [t.name, t]));
    expect(Object.keys(by).sort()).toEqual(["mine", "plain"]); // Ghost's own themes are not listed
    expect(by.mine).toMatchObject({ active: true, importable: true });
    expect(by.plain.importable).toBe(false); expect(by.plain.reason).toMatch(/manifest/i);
  });
  it("creates a linked copy with the model and the pictures restored, and activates nothing", async () => {
    const { b, owner, site } = await world();
    const res = await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "mine" }); expect(res.status).toBe(201);
    const j = await res.json();
    expect(j.theme.siteId).toBe(site); expect(j.theme.theme.pages.home.some((s: any) => s.settings.title === "Imported hello" && s.settings.image === `asset:${PNG_FILE}`)).toBe(true);
    expect((b.db.prepare("SELECT alt, credit FROM assets WHERE file=?").get(PNG_FILE) as any)).toMatchObject({ alt: "A hill", credit: "Someone" });
    expect(calls.some((c) => /^(PUT|POST)/.test(c))).toBe(false);
  });
  it("never overwrites: importing twice gives a second copy with a numeric suffix", async () => {
    const { owner, site } = await world();
    const a = await (await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "mine" })).json();
    const b2 = await (await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "mine" })).json();
    const names = (await owner.json("GET", "/api/themes")).map((t: any) => t.name).sort();
    expect(names).toEqual(["Mine", "Mine 2"]); expect(a.theme.id).not.toBe(b2.theme.id);
  });
  it("refuses a theme with no manifest, with a clear message", async () => {
    const { owner, site } = await world();
    const res = await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "plain" }); expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/manifest/i);
    expect((await owner.json("GET", "/api/themes")).length).toBe(0);
  });
  it("shows a clear message when Ghost refuses the download", async () => {
    const { owner, site } = await world(); zips.mine = 404;
    const res = await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "mine" }); expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/download/i);
  });
  it("skips a picture that is not a supported image and still imports", async () => {
    const { owner, site } = await world(); const bad = "deadbeefdeadbeef.png";
    zips.mine = zipWith(theme("Mine", bad), { [bad]: new TextEncoder().encode("<svg onload=alert(1)>") });
    const res = await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "mine" }); expect(res.status).toBe(201);
    const j = await res.json(); expect(j.warnings.join(" ")).toContain(bad);
  });
  it("rejects a hostile zip without creating anything", async () => {
    const { owner, site } = await world();
    const files: Files = buildTheme(theme("Mine", PNG_FILE)).files; files.set("../evil.txt", "x"); zips.mine = zipFiles(files);
    const res = await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "mine" }); expect(res.status).toBe(422);
    expect((await owner.json("GET", "/api/themes")).length).toBe(0);
  });
  it("lets editors import but not viewers", async () => {
    const w = await world(); const vw = await addUser(w.b, "vw"); const ed = await addUser(w.b, "ed"); grant(w.b, vw.id, w.site, "viewer"); grant(w.b, ed.id, w.site, "editor");
    expect((await vw.c.req("POST", `/api/sites/${w.site}/themes/import`, { name: "mine" })).status).toBe(403);
    expect((await ed.c.req("POST", `/api/sites/${w.site}/themes/import`, { name: "mine" })).status).toBe(201);
  });
});

describe("imported copies and the data they point at", () => {
  const withForm = () => applyCommand(theme("Mine", PNG_FILE), { op: "addSection", page: "home", type: "waitlist", settings: {} });
  const formIds = (doc: any) => JSON.stringify(doc).match(/f_[a-f0-9]{20}/g) ?? [];
  it("keeps a form's id on recovery, but gives a second copy its own so submissions never mix", async () => {
    const { owner, site } = await world(); const t = withForm(); const original = formIds(t); expect(original.length).toBeGreaterThan(0);
    zips.mine = zipWith(t, { [PNG_FILE]: PNG });
    const first = await (await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "mine" })).json();
    expect(formIds(first.theme.theme)).toEqual(original); // nothing else here uses it: live forms keep working after a recovery
    const second = await (await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "mine" })).json();
    expect(formIds(second.theme.theme).length).toBe(original.length);
    for (const id of formIds(second.theme.theme)) expect(original).not.toContain(id);
    expect(formIds((await owner.json("GET", `/api/themes/${first.theme.id}`)).theme)).toEqual(original); // the first copy is untouched
  });
  it("restores uploaded fonts so the copy still deploys with its typography", async () => {
    const { b, owner, site } = await world(); const WOFF2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 9, 8, 7, 6]); const font = `${sha256(WOFF2).slice(0, 32)}.woff2`;
    const t = applyCommand(theme("Mine", PNG_FILE), { op: "updateDesign", patch: { fonts: [{ family: "Mine", file: `asset:${font}`, weight: 400, style: "normal" }] } } as any);
    const files: Files = buildTheme(t).files; files.set(`assets/images/${PNG_FILE}`, PNG); files.set(`assets/fonts/${font}`, WOFF2); withManifest(files, t, () => ({ alt: "", credit: "" })); zips.mine = zipFiles(files);
    expect((await owner.req("POST", `/api/sites/${site}/themes/import`, { name: "mine" })).status).toBe(201);
    expect((b.db.prepare("SELECT mime FROM assets WHERE file=?").get(font) as any)?.mime).toBe("font/woff2");
  });
  it("lists themes without inflating their pictures", async () => {
    const { owner, site } = await world(); const big = new Uint8Array(3 * 1024 * 1024);
    const t = theme("Mine", PNG_FILE); const files: Files = buildTheme(t).files; files.set(`assets/images/${PNG_FILE}`, big); withManifest(files, t, () => ({ alt: "", credit: "" })); zips.mine = zipFiles(files);
    const t0 = Date.now(); const r = await owner.json("GET", `/api/sites/${site}/themes`);
    expect(r.themes.find((x: any) => x.name === "mine").importable).toBe(true); expect(Date.now() - t0).toBeLessThan(3000);
  });
});
