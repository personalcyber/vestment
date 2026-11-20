import { describe, it, expect } from "vitest";
import { buildTheme, createTheme, applyCommand } from "@ghost-editor/core";
import { validateTheme } from "../src/validate.ts";

describe("theme validator gate", () => {
  it("starter theme passes gscan with no errors", async () => {
    const { files } = buildTheme(createTheme("Starter", "starter"));
    const r = await validateTheme(files);
    if (!r.ok) console.log(JSON.stringify(r.errors, null, 1));
    console.log("warnings:", r.warnings.map((w) => w.code + " " + w.rule));
    expect(r.errors).toEqual([]);
  });
  it("supports Ghost's custom font variables (no GS051 warning)", async () => {
    const { files } = buildTheme(createTheme("Starter", "starter"));
    const r = await validateTheme(files);
    expect(r.warnings.map((w) => w.code + " " + w.rule).join()).not.toMatch(/GS051/);
    const hbs = files.get("default.hbs") as string;
    expect(hbs).toMatch(/--gb-font-h:var\(--gh-font-heading,/);
  });
  it("ships uploaded fonts inside the theme with @font-face and still validates", async () => {
    const file = "a".repeat(32) + ".woff2";
    let t = createTheme("F", "starter");
    t = applyCommand(t, { op: "updateDesign", patch: { fonts: [{ family: "My Face", file: `asset:${file}`, weight: 700, style: "italic" }], fontHeading: '"My Face", serif' } });
    const b = buildTheme(t, { assets: (f) => (f === file ? { bytes: new Uint8Array([0x77, 0x4f, 0x46, 0x32, 1, 2]), ext: "woff2" } : undefined) });
    expect(b.files.has(`assets/fonts/${file}`)).toBe(true);
    const css = b.files.get("assets/css/screen.css") as string;
    expect(css).toMatch(/@font-face\{font-family:"My Face";src:url\("\.\.\/fonts\/a+\.woff2"\) format\("woff2"\);font-weight:700;font-style:italic/);
    expect((await validateTheme(b.files)).errors).toEqual([]);
    const missing = buildTheme(t);
    expect(missing.warnings.join()).toMatch(/Missing font file/);
    expect(() => applyCommand(t, { op: "updateDesign", patch: { fonts: [{ family: "x", file: "asset:../../etc.woff2" }] } })).toThrow();
    expect(() => applyCommand(t, { op: "updateDesign", patch: { fontBody: "x}</style><script>" } })).toThrow();
  });
  it("passes Ghost's validator with robots.txt, breadcrumbs and FAQ data in place", async () => {
    let t = applyCommand(createTheme("S", "s"), { op: "updateDesign", patch: { seo: { robots: "User-agent: *\nSitemap: %SITE_URL%/sitemap.xml" } } });
    t = applyCommand(t, { op: "addSection", page: "home", type: "faq-groups", settings: {} });
    const { files } = buildTheme(t, { siteUrl: "https://blog.example.com" }); expect(files.has("robots.txt")).toBe(true);
    expect((await validateTheme(files)).errors).toEqual([]);
  });
  it("passes Ghost's validator with the 404 beacon in the error template", async () => {
    const { files } = buildTheme(createTheme("S", "s"), { formEndpoint: "https://editor.example.com" }); expect(files.get("error.hbs") as string).toContain("e/missing");
    expect((await validateTheme(files)).errors).toEqual([]);
  });
  it("passes Ghost's validator with the llms.txt template", async () => {
    const { files } = buildTheme(applyCommand(createTheme("S", "s"), { op: "updateDesign", patch: { seo: { llms: true } } })); expect(files.has("llms.hbs")).toBe(true);
    expect((await validateTheme(files)).errors).toEqual([]);
  });
  it("passes Ghost's validator with the cookie banner", async () => {
    const { files } = buildTheme(applyCommand(createTheme("S", "s"), { op: "updateDesign", patch: { consent: { enabled: true, policyLabel: "Privacy", policyUrl: "/privacy/" } } }));
    expect((await validateTheme(files)).errors).toEqual([]);
  });
  it("minified output is smaller, still valid JavaScript and CSS with every class intact, and passes Ghost's validator", async () => {
    const { createFromTemplate } = await import("@ghost-editor/core"); const { Script } = await import("node:vm");
    for (const id of ["blog", "saas"]) {
      const plain = buildTheme(createFromTemplate(id, "S", "s")), min = buildTheme(createFromTemplate(id, "S", "s"), { minify: true });
      expect(min.warnings.filter((w) => /minified/.test(w))).toEqual([]);
      const size = (b: typeof plain, k: string) => Buffer.byteLength(String(b.files.get(k))); expect(size(min, "assets/js/main.js")).toBeLessThan(size(plain, "assets/js/main.js") * 0.9); expect(size(min, "assets/css/screen.css")).toBeLessThan(size(plain, "assets/css/screen.css") * 0.995);
      expect(() => new Script(String(min.files.get("assets/js/main.js")))).not.toThrow();
      const classes = new Set(String(plain.files.get("assets/css/screen.css")).match(/\.gb-[a-z0-9-]+/g)); const minCss = String(min.files.get("assets/css/screen.css")); for (const c of classes) expect(minCss.includes(c), c).toBe(true);
      expect(minCss).toContain("color-mix("); expect((await validateTheme(min.files)).errors).toEqual([]);
    }
  });
  it("stays valid when sections are removed (an empty post block, so the body is not shown)", async () => {
    let t = createTheme("X", "x");
    for (const s of [...t.pages.post]) t = applyCommand(t, { op: "removeSection", page: "post", id: s.id });
    const { files, warnings } = buildTheme(t);
    expect(warnings.join()).toMatch(/no Post content section, so the post body is not shown/); expect(files.get("post.hbs") as string).toContain("{{#post}}{{/post}}"); expect(files.get("post.hbs") as string).not.toContain("gb-prose");
    expect((await validateTheme(files)).errors).toEqual([]);
  });
});

describe("custom page templates pass Ghost's validator", () => {
  it("custom-*.hbs files with and without their own accent colour are valid", async () => {
    let t = applyCommand(createTheme("S", "s"), { op: "addTemplate", name: "Landing page" }); t = applyCommand(t, { op: "addTemplate", name: "Press kit" });
    t = applyCommand(t, { op: "addSection", page: "custom-landing-page", type: "hero", settings: {} }); t = applyCommand(t, { op: "setTemplateBrand", slug: "press-kit", brand: "#b91c1c" });
    const { files } = buildTheme(t); expect(files.has("custom-landing-page.hbs") && files.has("custom-press-kit.hbs")).toBe(true); expect((await validateTheme(files)).errors).toEqual([]);
  });
});

describe("site icons pass Ghost's validator", () => {
  it("web manifest template and SVG icon asset are accepted", async () => {
    const { files } = buildTheme(applyCommand(createTheme("S", "s"), { op: "updateDesign", patch: { icons: { webManifest: true, svg: "monogram", letter: "S" } } }));
    expect(files.has("manifest.hbs") && files.has("assets/icon.svg")).toBe(true); expect((await validateTheme(files)).errors).toEqual([]);
  });
  it("sections with every post filter set pass gscan (Ghost wants authors:, not author:)", async () => {
    let t = createTheme("S", "s");
    const add = (page: any, type: string, settings: object) => { t = applyCommand(t, { op: "addSection", page, type, settings }); };
    const f = { featuredOnly: true, tag: "news", author: "alex" };
    add("home", "post-feed", f); add("posts", "post-feed", f); add("tag", "post-feed", f); add("home", "tagged-posts", f); add("home", "featured-post", { tag: "news", author: "alex" });
    add("home", "hero-carousel", { source: "featured", tag: "news", author: "alex" }); add("post", "related-posts", { relatedBy: "author", featuredOnly: true });
    expect((await validateTheme(buildTheme(t).files)).errors).toEqual([]);
  });
  it("a header with every option on passes gscan", async () => {
    let t = createTheme("S", "s");
    t = applyCommand(t, { op: "updateSection", id: t.header.id, settings: { bg: "glass", border: "shadow", shape: "floating", contentWidth: "full", overlay: true, lightText: true, menuAlign: "center", menuStyle: "pill", menuSize: "large", menuUppercase: true, tagline: true, subscribeStyle: "outline", showSignIn: true, announcement: "Hello", announcementUrl: "/x/" } });
    expect((await validateTheme(buildTheme(t).files)).errors).toEqual([]);
  });
});

describe("Tags section layouts", () => {
  it("pass gscan as pills, cards and list, on home and a tag page", async () => {
    let t = createTheme("T", "t");
    for (const layout of ["pills", "grid", "list"]) for (const page of ["home", "posts", "error"]) t = applyCommand(t, { op: "addSection", page, type: "tags", settings: { layout } } as any);
    t = applyCommand(t, { op: "addSection", page: "home", type: "tag-spotlight", settings: {} } as any);
    const r = await validateTheme(buildTheme(t).files); expect(r.errors).toEqual([]);
  });
});

describe("the ten playful sections", () => {
  it("pass gscan on home, blog and error pages", async () => {
    let t = createTheme("W", "w");
    for (const type of ["hero-typewriter", "flip-cards", "receipt", "boarding-pass", "chat-thread", "ring-gauges", "expanding-panels", "scroll-reveal-text", "terminal", "film-strip"])
      for (const page of ["home", "posts", "error"]) { try { t = applyCommand(t, { op: "addSection", page, type, settings: {} } as any); } catch { /* hero-typewriter is not offered on error pages */ } }
    const r = await validateTheme(buildTheme(t).files); expect(r.errors).toEqual([]);
  });
});

describe("the five posts + sidebar sections", () => {
  it("pass gscan on home, blog and error pages", async () => {
    let t = createTheme("A", "a");
    for (const type of ["feed-events-aside", "feed-picks-aside", "feed-join-aside", "feed-noticeboard-aside", "feed-tabs-aside"]) for (const page of ["home", "posts", "error"]) t = applyCommand(t, { op: "addSection", page, type, settings: {} } as any);
    const r = await validateTheme(buildTheme(t).files); expect(r.errors).toEqual([]);
  });
});

describe("the three event feed sections", () => {
  it("pass gscan on home, blog and error pages", async () => {
    let t = createTheme("E", "e");
    for (const type of ["event-ticker", "event-up-next", "event-tickets"]) for (const page of ["home", "posts", "error"]) t = applyCommand(t, { op: "addSection", page, type, settings: {} } as any);
    const r = await validateTheme(buildTheme(t).files); expect(r.errors).toEqual([]);
  });
});

describe("the five media sections", () => {
  it("pass gscan on home, blog and error pages", async () => {
    let t = createTheme("M", "m");
    for (const type of ["photo-deck", "story-circles", "vinyl-player", "contact-sheet", "image-scrubber"]) for (const page of ["home", "posts", "error"]) t = applyCommand(t, { op: "addSection", page, type, settings: {} } as any);
    const r = await validateTheme(buildTheme(t).files); expect(r.errors).toEqual([]);
  });
});


describe("cover image section background", () => {
  it("stays valid for Ghost's validator (gscan)", async () => {
    let t = createTheme("X", "x"); t = applyCommand(t, { op: "addSection", page: "home", type: "features", settings: { background: "cover" } } as any);
    for (const page of ["post", "page", "posts"] as const) t = applyCommand(t, { op: "addSection", page, type: page === "post" ? "related-posts" : "features", settings: { background: "cover" } } as any);
    expect((await validateTheme(buildTheme(t).files)).errors).toEqual([]);
  });
});
