import { describe, it, expect } from "vitest";
import { createTheme, createFromTemplate, applyCommand, buildTheme, renderPage, Theme, describeFields, getDef } from "../src/index.ts";

const IMG = "https://example.com/hills.jpg";
const withBg = (bg: Record<string, unknown> | null = {}, page = "home") => applyCommand(createTheme("T", "t"), { op: "setPageBackground", page, background: bg === null ? null : { image: IMG, ...bg } } as any);
const home = (t: ReturnType<typeof withBg>) => buildTheme(t).files.get("home.hbs") as string;
const css = (t: ReturnType<typeof withBg>) => buildTheme(t).files.get("assets/css/screen.css") as string;

describe("page background: model and command", () => {
  it("is empty by default and old themes still load", () => {
    expect(createTheme("T", "t").pageBackgrounds).toEqual({});
    const { pageBackgrounds: _p, ...old } = JSON.parse(JSON.stringify(createTheme("T", "t"))); expect(Theme.parse(old).pageBackgrounds).toEqual({});
  });
  it("sets, replaces and clears a page's background, with defaults", () => {
    const t = withBg({}); expect(t.pageBackgrounds.home).toEqual({ image: IMG, effect: "fixed", overlay: 35, tone: "light", position: "center" });
    const t2 = applyCommand(t, { op: "setPageBackground", page: "home", background: { image: IMG, effect: "scroll", overlay: 60, tone: "dark" } } as any); expect(t2.pageBackgrounds.home).toMatchObject({ effect: "scroll", overlay: 60, tone: "dark" });
    expect(applyCommand(t2, { op: "setPageBackground", page: "home", background: null } as any).pageBackgrounds).toEqual({});
  });
  it("refuses an unknown page, an empty image and a silly overlay", () => {
    const t = createTheme("T", "t");
    expect(() => applyCommand(t, { op: "setPageBackground", page: "nope", background: { image: IMG } } as any)).toThrow();
    expect(() => applyCommand(t, { op: "setPageBackground", page: "home", background: { image: "" } } as any)).toThrow();
    expect(() => applyCommand(t, { op: "setPageBackground", page: "home", background: { image: IMG, overlay: 95 } } as any)).toThrow();
  });
  it("works for custom page templates and goes away with the template", () => {
    let t = applyCommand(createTheme("T", "t"), { op: "addTemplate", name: "Landing" }); const key = Object.keys(t.pages).find((k) => k.startsWith("custom-"))!;
    t = applyCommand(t, { op: "setPageBackground", page: key, background: { image: IMG } } as any); expect(t.pageBackgrounds[key]).toBeTruthy(); expect(buildTheme(t).files.get(`${key}.hbs`)).toContain("gb-pagebg");
    t = applyCommand(t, { op: "removeTemplate", slug: key.slice(7) }); expect(t.pageBackgrounds[key]).toBeUndefined(); expect(Theme.safeParse(t).success).toBe(true);
  });
  it("undo returns the page to no background", () => { /* one command, one history step: covered by the shared command tests; here the pure result is checked */ expect(withBg(null).pageBackgrounds).toEqual({}); });
});

describe("page background: theme output", () => {
  it("puts a fixed, decorative picture layer behind only that page's content", () => {
    const t = withBg({}); const html = home(t);
    expect(html).toContain('class="gb-pagebg gb-pagebg-fixed gb-pagebg-light"'); expect(html).toContain('aria-hidden="true"'); expect(html).toContain('alt=""'); expect(html).toContain(IMG);
    expect((buildTheme(t).files.get("post.hbs") as string)).not.toContain("gb-pagebg");
    expect(css(t)).toMatch(/\.gb-pagebg\{[^}]*position:fixed[^}]*z-index:-1/);
  });
  it("can scroll with the page instead", () => { expect(home(withBg({ effect: "scroll" }))).toContain("gb-pagebg-scroll"); expect(css(withBg({ effect: "scroll" }))).toMatch(/\.gb-pagebg-scroll\{[^}]*position:absolute/); });
  it("carries the darkness and the focal point as variables", () => { const html = home(withBg({ overlay: 60, position: "top" })); expect(html).toContain("--gb-ov:0.6"); expect(html).toContain("--gb-op:top"); });
  it("a dark picture switches the see-through sections to light text", () => {
    expect(home(withBg({ tone: "dark" }))).toContain("gb-pagebg-dark"); expect(css(withBg({ tone: "dark" }))).toMatch(/:has\(\.gb-pagebg-dark\)[^{]*\{[^}]*--gb-text:/);
  });
  it("shows in the editor preview too", () => { expect(renderPage(withBg({}), "home", { assetBase: "/a/" })).toContain("gb-pagebg"); });
  it("uses an uploaded picture by its asset reference", () => {
    const t = applyCommand(createTheme("T", "t"), { op: "setPageBackground", page: "home", background: { image: "asset:abcdef0123456789.png" } } as any);
    const r = buildTheme(t, { assets: (f: string) => (f === "abcdef0123456789.png" ? { bytes: new Uint8Array([1, 2, 3]), ext: "png" } : undefined) });
    expect(r.files.get("home.hbs")).toContain('{{asset "images/abcdef0123456789.png"}}'); expect(r.files.has("assets/images/abcdef0123456789.png")).toBe(true);
  });
  it("leaves themes without a background exactly as they were", () => { const t = createFromTemplate("starter", "S", "s"); expect(buildTheme(t).files.get("home.hbs")).not.toContain("gb-pagebg"); });
});

describe("page background: unsafe pictures", () => {
  it("draws no layer for an address that is not a usable picture, and keeps hostile text out of the markup", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,<script>1</script>"]) expect(home(withBg({ image: bad })), bad).not.toContain("gb-pagebg");
    const h = home(withBg({ image: 'https://x.test/a.jpg" onerror="alert(1)' })); expect(h).not.toMatch(/\sonerror=["']/); expect(h).toContain("&quot;"); expect(home(withBg({ image: "https://x.test/{{@site.title}}.jpg" }))).not.toContain("{{@site.title}}");
  });
});

describe("transparent and glass sections", () => {
  it("offers a glass background: a translucent, blurred panel that keeps text readable over the picture", () => {
    const t = applyCommand(withBg({}), { op: "addSection", page: "home", type: "text", settings: { background: "glass", title: "Hi" } });
    expect(home(t)).toContain("gb-bg-glass"); expect(css(t)).toMatch(/\.gb-bg-glass\{[^}]*backdrop-filter:blur/);
  });
  it("describes none as see-through over a page picture", () => {
    const f = JSON.stringify(describeFields(getDef("text").schema).find((x) => x.key === "background"));
    expect(f).toMatch(/see-through|picture/i);
  });
});
