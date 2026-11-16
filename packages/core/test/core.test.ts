import { describe, it, expect } from "vitest";
import { applyCommand, buildTheme, createTheme, PAGE_TYPES, renderPage, esc } from "../src/index.ts";
import { url } from "../src/util.ts";

describe("injection safety", () => {
  it("user text cannot inject Handlebars or HTML", () => {
    let t = createTheme("T", "t");
    t = applyCommand(t, { op: "updateSection", id: t.pages.home[0].id, settings: { title: "{{@site.title}}<script>alert(1)</script>{{#each x}}" } });
    const { files } = buildTheme(t);
    const home = files.get("home.hbs") as string;
    expect(home).not.toContain("<script>alert");
    expect(home).not.toMatch(/\{\{@site\.title\}\}<script/);
    const html = renderPage(t, "home");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    // braces are emitted as entities: displayed literally by browsers, never evaluated by Handlebars
    expect(html).toContain("&#123;&#123;@site.title&#125;&#125;");
    expect(html).not.toContain("My Publication&lt;script");
  });
  it("neutralises javascript: URLs and adds https://", () => {
    expect(url("javascript:alert(1)")).toBe("#");
    expect(url("data:text/html,x")).toBe("#");
    expect(url("example.com/x")).toBe("https://example.com/x");
    expect(url("/relative")).toBe("/relative"); expect(url("mailto:a@b.co")).toBe("mailto:a@b.co");
    expect(esc('"><')).toBe("&quot;&gt;&lt;");
  });
  it("custom CSS cannot close its style tag", () => {
    let t = createTheme("T", "t");
    t = applyCommand(t, { op: "updateDesign", patch: { customCss: "a{}</style><script>x</script>" } });
    expect(buildTheme(t).files.get("assets/css/screen.css") as string).not.toContain("</style");
  });
});

describe("commands", () => {
  it("is pure, validates and enforces placement", () => {
    const t = createTheme("T", "t"); const before = JSON.stringify(t);
    const t2 = applyCommand(t, { op: "addSection", page: "home", type: "faq", index: 0 });
    expect(JSON.stringify(t)).toBe(before); expect(t2.pages.home[0].type).toBe("faq");
    expect(() => applyCommand(t, { op: "addSection", page: "home", type: "post-content" })).toThrow(/cannot be placed/);
    expect(() => applyCommand(t, { op: "addSection", page: "home", type: "header" })).toThrow(/global/);
    expect(() => applyCommand(t, { op: "addSection", page: "home", type: "nope" })).toThrow(/Unknown section/);
    expect(() => applyCommand(t, { op: "updateSection", id: t.pages.home[0].id, settings: { titleLevel: 9 } })).toThrow();
  });
  it("every page type builds and previews with no unresolved mustaches", () => {
    const t = createTheme("T", "t");
    for (const p of PAGE_TYPES) expect(renderPage(t, p)).not.toMatch(/\{\{/);
  });
  it("output is deterministic", () => {
    const a = buildTheme(createTheme("T", "t")).files; const b = buildTheme(createTheme("T", "t")).files;
    const strip = (f: typeof a) => [...f].map(([k, v]) => [k, String(v).replace(/s_[a-f0-9]{10}/g, "ID")].join("=")).join("\n");
    expect(strip(a)).toBe(strip(b));
  });
});

import { describeFields, getDef } from "../src/index.ts";
describe("video embeds + array metadata", () => {
  const render = (u: string) => { const d = getDef("video"); return d.render(d.schema.parse({ url: u }), { design: createTheme("T", "t").design, t: (k: string) => k, img: () => "", preview: false, page: "home" }, "x"); };
  it("only embeds allow-listed providers via nocookie/dnt URLs", () => {
    expect(render("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(render("https://youtu.be/dQw4w9WgXcQ")).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(render("https://vimeo.com/123456789")).toContain("player.vimeo.com/video/123456789?dnt=1");
    for (const bad of ["javascript:alert(1)", "https://evil.example/x", "https://www.youtube.com/watch?v=a\"onload=\"x", "data:text/html,<script>", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ"])
      expect(render(bad), bad).not.toContain("<iframe");
  });
  it("describes array item fields with a blank template", () => {
    const f = describeFields(getDef("pricing").schema).find((x) => x.key === "plans")!;
    expect(f.item?.fields.map((x) => x.key)).toContain("tierSlug");
    expect(f.item?.blank).toMatchObject({ name: "", buttonLabel: "Choose" });
    expect(f.item?.max).toBe(5); expect(f.item?.min).toBe(1);
    expect(describeFields(getDef("features").schema).find((x) => x.key === "items")?.item?.blank).toMatchObject({ title: "", text: "" });
  });
});

describe("motion + visibility settings", () => {
  it("emit reveal/hide classes only when set, and the CSS respects reduced motion", () => {
    let t = createTheme("T", "t");
    const id = t.pages.home[0].id;
    expect(buildTheme(t).files.get("home.hbs") as string).not.toMatch(/gb-reveal|gb-hide/);
    t = applyCommand(t, { op: "updateSection", id, settings: { reveal: "up", hideOn: "phone" } });
    expect(buildTheme(t).files.get("home.hbs") as string).toMatch(/gb-reveal-up gb-hide-phone/);
    expect(() => applyCommand(t, { op: "updateSection", id, settings: { reveal: "spin" } })).toThrow();
    expect(buildTheme(t).files.get("assets/css/screen.css") as string).toMatch(/prefers-reduced-motion:reduce[\s\S]*gb-reveal-fade/);
  });
});

import { menuUrl, redirectRegex } from "../src/index.ts";
describe("menu + redirects", () => {
  it("normalises menu URLs and names the offending link", () => {
    expect(menuUrl("example.com/x")).toBe("https://example.com/x"); expect(menuUrl("/about/")).toBe("/about/"); expect(menuUrl("#top")).toBe("#top");
    expect(() => menuUrl("javascript:alert(1)")).toThrow(/Unsupported link scheme/);
    const t = createTheme("T", "t");
    const t2 = applyCommand(t, { op: "setMenu", navigation: [{ label: "Docs", url: "docs.example.com" }], secondary: [] });
    expect(t2.menu?.navigation[0].url).toBe("https://docs.example.com");
    expect(() => applyCommand(t, { op: "setMenu", navigation: [{ label: "Bad link", url: "javascript:x" }], secondary: [] })).toThrow(/Menu link “Bad link”/);
    expect(renderPage(t2, "home")).toContain('href="https://docs.example.com"');
    expect(applyCommand(t2, { op: "clearMenu" }).menu).toBeNull();
  });
  it("validates redirects and builds safe anchored regexes", () => {
    const t = createTheme("T", "t");
    expect(() => applyCommand(t, { op: "setRedirects", redirects: [{ from: "old", to: "/new/", permanent: true }] })).toThrow();
    expect(() => applyCommand(t, { op: "setRedirects", redirects: [{ from: "/a/", to: "javascript:x", permanent: true }] })).toThrow();
    expect(() => applyCommand(t, { op: "setRedirects", redirects: [{ from: "/a/", to: "/b/", permanent: true }, { from: "/a/", to: "/c/", permanent: true }] })).toThrow(/Duplicate/);
    expect(() => applyCommand(t, { op: "setRedirects", redirects: [{ from: "/a/", to: "/a/", permanent: true }] })).toThrow(/itself/);
    const re = new RegExp(redirectRegex("/old.page/"));
    expect(re.test("/old.page/")).toBe(true); expect(re.test("/old.page")).toBe(true); expect(re.test("/oldXpage/")).toBe(false); expect(re.test("/old.page/more")).toBe(false);
  });
});

describe("text stays readable on brand/gradient backgrounds", () => {
  it("the on-brand text rules come after the shared muted-text rules in the cascade", () => {
    const css = buildTheme(createTheme("T", "t")).files.get("assets/css/screen.css") as string;
    const at = (needle: string) => { const i = css.indexOf(needle); expect(i, needle).toBeGreaterThan(-1); return i; };
    // equal specificity: the later rule wins, so brand/gradient overrides must be later than .gb-cta p / .gb-lead / .gb-meta
    expect(at(".gb-bg-brand .gb-lead")).toBeGreaterThan(at(".gb-cta p{")); expect(at(".gb-bg-brand .gb-lead")).toBeGreaterThan(at(".gb-lead{"));
    expect(at(".gb-bg-gradient .gb-lead")).toBeGreaterThan(at(".gb-cta p{"));
  });
});
