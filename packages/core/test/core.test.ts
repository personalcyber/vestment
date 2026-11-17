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
  const render = (u: string) => { const d = getDef("video"); return d.render(d.schema.parse({ url: u }), { design: createTheme("T", "t").design, t: (k: string) => k, img: () => "", dims: () => undefined, preview: false, page: "home" }, "x"); };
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

describe("icon and browser-colour tags", () => {
  it("adds the Apple touch icon (only when the site has an icon) and a brand theme-color to every page", () => {
    const t = applyCommand(createTheme("T", "t"), { op: "updateDesign", patch: { brand: "#ff0066" } });
    const def = buildTheme(t).files.get("default.hbs") as string;
    expect(def).toMatch(/<meta name="theme-color" content="\{\{#if @custom\.brand_color\}\}\{\{@custom\.brand_color\}\}\{\{else\}\}#ff0066\{\{\/if\}\}">/);
    expect(def).toContain('{{#if @site.icon}}<link rel="apple-touch-icon" href="{{@site.icon}}">{{/if}}');
    expect(def.indexOf("apple-touch-icon")).toBeLessThan(def.indexOf("{{ghost_head}}")); // Ghost adds the standard favicon itself
  });
});

describe("shared archive layout", () => {
  it("makes tag and author pages follow the Blog layout under their own header", () => {
    let t = createTheme("T", "t");
    t = applyCommand(t, { op: "addSection", page: "posts", type: "stats" }); t = applyCommand(t, { op: "addSection", page: "posts", type: "hero" }); // hero is not allowed on tag/author pages
    const own = buildTheme(t).files; expect(own.get("tag.hbs") as string).not.toContain("gb-s-stats");
    t = applyCommand(t, { op: "setArchive", mode: "shared" });
    const f = buildTheme(t).files; const tag = f.get("tag.hbs") as string; const author = f.get("author.hbs") as string;
    for (const h of [tag, author]) { expect(h).toContain("gb-s-archive-header"); expect(h).toContain("gb-s-stats"); expect(h).toContain("gb-s-post-feed"); expect(h).not.toContain("gb-s-hero"); }
    expect(tag).toContain("{{#tag}}"); expect(author).toContain("{{#author}}"); expect(tag).not.toContain("{{#author}}"); // each keeps its own, valid, header markup
    expect(tag.indexOf("gb-s-archive-header")).toBeLessThan(tag.indexOf("gb-s-stats")); // header first
    expect((f.get("index.hbs") as string)).toContain("gb-s-stats"); // the Blog page itself is unchanged
    expect(applyCommand(t, { op: "setArchive", mode: "own" }).archive).toBe("own"); expect(() => applyCommand(t, { op: "setArchive", mode: "x" as any })).toThrow();
  });
  it("still renders a header when the tag page has none of its own, and edits to the Blog layout flow through", () => {
    let t = createTheme("T", "t"); const hdr = t.pages.tag.find((s) => s.type === "archive-header")!;
    t = applyCommand(t, { op: "removeSection", page: "tag", id: hdr.id }); t = applyCommand(t, { op: "setArchive", mode: "shared" });
    expect(buildTheme(t).files.get("tag.hbs") as string).toContain("gb-s-archive-header");
    t = applyCommand(t, { op: "updateSection", id: t.pages.posts[0].id, settings: { columns: 2 } });
    expect(buildTheme(t).files.get("tag.hbs") as string).toContain("gb-cols-2");
    expect(renderPage(t, "tag")).not.toMatch(/\{\{/);
  });
});

import { fieldNames, mk } from "../src/index.ts";
describe("forms core", () => {
  it("derives stable, unique, safe field names from labels", () => {
    expect(fieldNames([{ label: "Your name" }, { label: "Email address" }, { label: "Your name" }, { label: "" }, { label: "!!!" }, { label: "Ünïcode ñame" }, { label: "_hp" }, { label: "formId" }]))
      .toEqual(["your_name", "email_address", "your_name_2", "field_4", "field_5", "unicode_name", "hp", "formid_2"]);
    expect(fieldNames([{ label: "x".repeat(100) }])[0].length).toBe(30);
  });
  it("gives every form a unique key that callers cannot choose, copy or change", () => {
    let t = createTheme("T", "t");
    t = applyCommand(t, { op: "addSection", page: "home", type: "form", settings: { formId: "attacker_chosen" } });
    t = applyCommand(t, { op: "addSection", page: "home", type: "waitlist" });
    const [f, w] = t.pages.home.slice(-2); expect(f.settings.formId).toMatch(/^f_[a-f0-9]{20}$/); expect(f.settings.formId).not.toBe("attacker_chosen"); expect(w.settings.formId).not.toBe(f.settings.formId);
    t = applyCommand(t, { op: "duplicateSection", page: "home", id: f.id }); const copy = t.pages.home.find((s) => s.type === "form" && s.id !== f.id)!;
    expect(copy.settings.formId).toMatch(/^f_/); expect(copy.settings.formId).not.toBe(f.settings.formId); expect(copy.settings.fields).toEqual(f.settings.fields); // copied content, new address
    t = applyCommand(t, { op: "updateSection", id: f.id, settings: { formId: "hijack", title: "New title" } });
    const after = t.pages.home.find((s) => s.id === f.id)!; expect(after.settings.formId).toBe(f.settings.formId); expect(after.settings.title).toBe("New title");
    expect(mk("form").settings.formId).toMatch(/^f_/); expect(mk("hero").settings).not.toHaveProperty("formId");
    // pasting a saved section into another theme also yields a fresh key
    const pasted = applyCommand(createTheme("U", "u"), { op: "addSection", page: "home", type: "form", settings: f.settings }); expect(pasted.pages.home.at(-1)!.settings.formId).not.toBe(f.settings.formId);
  });
  it("renders accessible, escaped, spam-guarded markup that posts to the configured endpoint", () => {
    let t = createTheme("T", "t");
    t = applyCommand(t, { op: "addSection", page: "home", type: "form", settings: { title: "<b>Hi</b>", fields: [{ label: "Name \"quoted\"", type: "text", required: true }, { label: "Topic", type: "select", options: ["A <1>", "B"] }, { label: "Agree", type: "checkbox", required: true }], redirectUrl: "javascript:alert(1)" } });
    const f = t.pages.home.at(-1)!; const home = buildTheme(t, { formEndpoint: "https://edit.example.com" }).files.get("home.hbs") as string;
    expect(home).toContain(`action="https://edit.example.com/f/${f.settings.formId}"`); expect(home).toContain('name="_hp"'); expect(home).toContain('tabindex="-1"'); expect(home).toContain("data-gb-form");
    expect(home).toContain("&lt;b&gt;Hi&lt;/b&gt;"); expect(home).not.toContain("<b>Hi</b>"); expect(home).toContain("A &lt;1&gt;"); expect(home).toMatch(/<label for="gb-f-[^"]+-name_quoted">Name &quot;quoted&quot;/);
    expect(home).toContain('data-redirect="#"'); // javascript: URL neutralised
    expect(home.match(/<input[^>]*required/g)!.length + (home.match(/<select[^>]*required/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(renderPage(t, "home")).toContain(`action="/f/${f.settings.formId}"`); // preview posts to the editor's own origin
  });
  it("warns when forms exist but no public URL is configured, and only then", () => {
    let t = createTheme("T", "t"); expect(buildTheme(t).warnings.join()).not.toMatch(/public URL/);
    t = applyCommand(t, { op: "addSection", page: "home", type: "waitlist" });
    expect(buildTheme(t).warnings.join()).toMatch(/GHOSTBUILDER_PUBLIC_URL/); expect(buildTheme(t, { formEndpoint: "https://x.example" }).warnings.join()).not.toMatch(/public URL/); expect(buildTheme(t, { preview: true }).warnings.join()).not.toMatch(/public URL/);
  });
  it("waitlist: launched switch swaps the form for a button; count and variants render", () => {
    let t = applyCommand(createTheme("T", "t"), { op: "addSection", page: "home", type: "waitlist", settings: { showCount: true, variant: "bar", askName: true } });
    const w = t.pages.home.at(-1)!; let html = buildTheme(t, { formEndpoint: "https://e.example" }).files.get("home.hbs") as string;
    expect(html).toContain("gb-wl-bar"); expect(html).toContain("data-gb-count"); expect(html).toContain('<p class="gb-count" hidden>'); // hidden until a real number arrives expect(html).toContain(`data-count-url="https://e.example/f/${w.settings.formId}/count"`); expect(html).toContain('name="name"'); expect(html).toContain("data-waitlist");
    t = applyCommand(t, { op: "updateSection", id: w.id, settings: { launched: true, launchedUrl: "https://app.example.com" } }); html = buildTheme(t, { formEndpoint: "https://e.example" }).files.get("home.hbs") as string;
    expect(html).not.toContain("data-waitlist"); expect(html).toContain('href="https://app.example.com"'); expect(html).not.toContain("data-gb-count");
  });
});

import { DEFAULT_STRINGS } from "../src/index.ts";
describe("translatable strings", () => {
  it("replaces visitor-facing words, resets on empty, and escapes what it is given", () => {
    let t = applyCommand(createTheme("T", "t"), { op: "setString", key: "Subscribe", value: "Suscribirse" });
    expect(buildTheme(t).files.get("default.hbs") as string).toContain("Suscribirse");
    t = applyCommand(t, { op: "setString", key: "Load more", value: "Cargar <más>" }); t = applyCommand(t, { op: "setString", key: "Copy", value: "Copiar" });
    const def = buildTheme(t).files.get("default.hbs") as string; expect(def).toContain('data-s-copy="Copiar"'); expect(def).toContain('data-s-more="Cargar &lt;más&gt;"');
    t = applyCommand(t, { op: "setString", key: "Subscribe", value: "   " }); expect(t.strings).not.toHaveProperty("Subscribe"); // blank = default, never an empty button
    expect(buildTheme(t).files.get("default.hbs") as string).toContain("Subscribe");
    expect(Object.keys(DEFAULT_STRINGS)).toEqual(expect.arrayContaining(["Subscribe", "Search", "Load more", "Copy", "Copied", "By", "min read"]));
  });
});

describe("image dimensions and lightbox", () => {
  const png = (w: number, h: number) => { const b = new Uint8Array(40); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
  const assets = (m: Record<string, Uint8Array>) => (f: string) => (m[f] ? { bytes: m[f], ext: "png" } : undefined);
  it("uses the real pixel size of embedded images so space is held while they load", () => {
    const hero = "a".repeat(32) + ".png", g1 = "b".repeat(32) + ".png";
    let t = createTheme("T", "t"); const h = t.pages.home[0];
    t = applyCommand(t, { op: "updateSection", id: h.id, settings: { image: `asset:${hero}`, imageAlt: "x" } });
    t = applyCommand(t, { op: "addSection", page: "home", type: "gallery", settings: { items: [{ image: `asset:${g1}`, alt: "one" }, { image: "https://example.com/p.jpg", alt: "ext" }] } });
    const home = buildTheme(t, { assets: assets({ [hero]: png(1920, 1080), [g1]: png(900, 1350) }) }).files.get("home.hbs") as string;
    expect(home).toMatch(/gb-hero-img"[^>]*width="1920" height="1080"/); expect(home).toMatch(/src="\{\{asset "images\/b+\.png"\}\}"[^>]*width="900" height="1350"/);
    expect(home).toMatch(/src="https:\/\/example\.com\/p\.jpg"[^>]*width="600" height="400"/); // external: sensible default
    expect(home).toContain('decoding="async"');
  });
  it("makes galleries open a lightbox by default (full-size link, accessible markup), and can switch it off", () => {
    let t = applyCommand(createTheme("T", "t"), { op: "addSection", page: "home", type: "gallery", settings: { items: [{ image: "https://e.com/a.jpg", alt: "A <b>" }] } });
    const on = buildTheme(t).files.get("home.hbs") as string; expect(on).toContain("data-gb-lightbox"); expect(on).toContain('<a class="gb-lb" href="https://e.com/a.jpg" data-gb-lb>'); expect(on).toContain('alt="A &lt;b&gt;"');
    const css = buildTheme(t).files.get("assets/css/screen.css") as string; expect(css).toContain(".gb-lightbox"); expect(css).toContain("inset-inline-end");
    const g = t.pages.home.at(-1)!; t = applyCommand(t, { op: "updateSection", id: g.id, settings: { lightbox: false } });
    const off = buildTheme(t).files.get("home.hbs") as string; expect(off).not.toContain("data-gb-lightbox"); expect(off).not.toContain("gb-lb");
    expect(buildTheme(t).files.get("default.hbs") as string).toContain('data-s-viewer="Image viewer"');
  });
});
