import { describe, it, expect } from "vitest";
import { applyCommand, buildTheme, createTheme, PAGE_TYPES, renderPage, esc, flattenMenu, parseMenu, findSectionFor, headingCommands } from "../src/index.ts";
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
  const render = (u: string) => { const d = getDef("video"); return d.render(d.schema.parse({ url: u }), { design: createTheme("T", "t").design, t: (k: string) => k, img: () => "", dims: () => undefined, credit: () => "", preview: false, page: "home" }, "x"); };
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
    // dropdown children: flat "- " labels for Ghost, never on the first link, and round-trips from Ghost
    const nested = applyCommand(t, { op: "setMenu", navigation: [{ label: "First", url: "/", dropdown: true }, { label: "Products", url: "/p/" }, { label: "- Sneaky", url: "/a/", dropdown: true }, { label: "Plans", url: "/plans/", dropdown: true }], secondary: [] });
    expect(nested.menu!.navigation.map((l) => l.dropdown)).toEqual([false, false, true, true]);
    expect(nested.menu!.navigation[2].label).toBe("Sneaky");
    const flat = flattenMenu(nested.menu!.navigation); expect(flat.map((l) => l.label)).toEqual(["First", "Products", "- Sneaky", "- Plans"]);
    expect(parseMenu(flat)).toEqual(nested.menu!.navigation.map((l) => ({ label: l.label, url: l.url, dropdown: l.dropdown })));
    expect(renderPage(nested, "home")).toContain("- Plans");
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

describe("blog page search title (seo.blogPageMeta)", () => {
  it("leaves routes.yaml unchanged when off, and binds /blog/ to the page named blog when on", () => {
    const t = createTheme("T", "t"); const off = buildTheme(t).files.get("routes.yaml") as string;
    expect(t.design.seo.blogPageMeta).toBe(false); expect(off).not.toContain("data:");
    expect(off).toBe("routes:\n  /:\n    template: home\n\ncollections:\n  /blog/:\n    permalink: /{slug}/\n    template: index\n\ntaxonomies:\n  tag: /tag/{slug}/\n  author: /author/{slug}/\n");
    const on = buildTheme(applyCommand(t, { op: "updateDesign", patch: { seo: { blogPageMeta: true } } })).files.get("routes.yaml") as string;
    expect(on).toContain("  /blog/:\n    permalink: /{slug}/\n    template: index\n    data: page.blog\n"); expect(on.replace("    data: page.blog\n", "")).toBe(off);
  });
  it("updateDesign merges seo, and checks the lengths", () => {
    let t = createTheme("T", "t"); t = applyCommand(t, { op: "updateDesign", patch: { seo: { robots: "User-agent: *" } } });
    t = applyCommand(t, { op: "updateDesign", patch: { seo: { blogPageMeta: true } } }); expect(t.design.seo).toMatchObject({ robots: "User-agent: *", blogPageMeta: true, breadcrumbs: true });
    expect(() => applyCommand(t, { op: "updateDesign", patch: { seo: { blogMetaTitle: "short" } } })).toThrow(); expect(() => applyCommand(t, { op: "updateDesign", patch: { seo: { blogMetaDescription: "x".repeat(161) } } })).toThrow();
    expect(applyCommand(t, { op: "updateDesign", patch: { seo: { blogMetaTitle: "A good blog title" } } }).design.seo.blogMetaTitle).toBe("A good blog title");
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
  it("keeps exactly one H1 on tag and author pages (the header's), and /blog/ keeps its own", () => {
    const t0 = createTheme("T", "t"); let t = t0; // the default Blog layout: a feed titled "All posts" that is the page's H1
    const h1s = (h: string) => (h.match(/<h1[\s>]/g) ?? []).length;
    const own = buildTheme(t).files; expect(h1s(own.get("index.hbs") as string)).toBe(1); // before: the blog page itself
    t = applyCommand(t, { op: "setArchive", mode: "shared" }); const f = buildTheme(t).files;
    expect(h1s(f.get("index.hbs") as string)).toBe(1);
    for (const n of ["tag.hbs", "author.hbs"]) { const h = f.get(n) as string; expect(h1s(h), n).toBe(1); expect(h, n).toContain("{{name}}</h1>"); expect(h, n).toContain("All posts</h2>"); }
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

import { fieldNames, mk, registry, createFromTemplate } from "../src/index.ts";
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
    expect(buildTheme(t).warnings.join()).toMatch(/VESTMENT_PUBLIC_URL/); expect(buildTheme(t, { formEndpoint: "https://x.example" }).warnings.join()).not.toMatch(/public URL/); expect(buildTheme(t, { preview: true }).warnings.join()).not.toMatch(/public URL/);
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

describe("section sizing and phone-only settings", () => {
  it("emits height/alignment/phone classes and variables only when set, with sane bounds", () => {
    let t = createTheme("T", "t"); const id = t.pages.home[0].id;
    const plain = buildTheme(t).files.get("home.hbs") as string; expect(plain).not.toMatch(/gb-minh-|gb-va-|gb-pt-|--gb-ppt|--gb-ppb/);
    t = applyCommand(t, { op: "updateSection", id, settings: { minHeight: "large", valign: "middle", phoneSpaceAbove: 0.15, phoneSpaceBelow: 0, phoneText: "small" } });
    const home = buildTheme(t).files.get("home.hbs") as string;
    expect(home).toMatch(/class="gb-section gb-s-hero [^"]*gb-minh-large gb-va-middle gb-pt-small"/); expect(home).toContain("--gb-ppt:0.15"); expect(home).toContain("--gb-ppb:0");
    for (const bad of [{ minHeight: "huge" }, { valign: "center" }, { phoneSpaceAbove: -1 }, { phoneSpaceBelow: 5 }, { phoneText: "tiny" }]) expect(() => applyCommand(t, { op: "updateSection", id, settings: bad }), JSON.stringify(bad)).toThrow();
  });
  it("applies phone padding and text scale only on small screens, after the base rules so they win", () => {
    const css = buildTheme(createTheme("T", "t")).files.get("assets/css/screen.css") as string;
    const base = css.indexOf(".gb-section{padding-block"); const phone = css.indexOf("padding-block-start:calc(var(--gb-ppt"); expect(base).toBeGreaterThan(-1); expect(phone).toBeGreaterThan(base); // the override comes later (equal specificity)
    expect(css.slice(css.lastIndexOf("@media", phone), phone)).toContain("max-width:720px");
    expect(css).toMatch(/\.gb-minh-full\{min-height:100vh;min-height:100svh\}/); expect(css).toMatch(/\.gb-pt-small\{--gb-ts:\.85/); expect(css).toContain("calc(2rem*var(--gb-ts,1))"); expect(css).toContain("calc(clamp(2rem,5vw,3.75rem)*var(--gb-ts,1))");
  });
  it("is available on every page section (the shared Common settings), not on header/footer", () => {
    for (const type of ["hero", "features", "pricing", "faq", "gallery", "form", "post-feed", "post-content", "text", "spacer"]) expect(Object.keys((registry.get(type)!.schema as any).shape), type).toEqual(expect.arrayContaining(["minHeight", "valign", "phoneText", "phoneSpaceAbove", "spaceAbove", "spaceBelow"]));
    expect(Object.keys((registry.get("header")!.schema as any).shape)).not.toContain("minHeight");
  });
});

describe("post sidebar", () => {
  const withSidebar = (settings: Record<string, unknown> = {}) => {
    const b = createTheme("T", "t"); const pc = b.pages.post.find((x) => x.type === "post-content")!;
    return applyCommand(applyCommand(b, { op: "removeSection", page: "post", id: pc.id }), { op: "addSection", page: "post", type: "post-sidebar", settings });
  };
  it("renders the article and a labelled sidebar inside the post context, with every widget type", () => {
    const t = withSidebar({ widgets: [{ type: "about" }, { type: "recent", title: "Recent" }, { type: "tags", title: "Tags" }, { type: "subscribe", title: "Join", text: "Weekly", label: "Go" }, { type: "share", title: "Share" }, { type: "toc" }, { type: "note", text: "A <b>note</b>" }, { type: "button", label: "Buy", url: "javascript:alert(1)" }] });
    const post = buildTheme(t).files.get("post.hbs") as string;
    expect(post).toContain("{{#post}}"); expect(post).toMatch(/<aside class="gb-sidebar" aria-label="Sidebar">/); expect(post).toContain("{{content}}");
    for (const w of ["about", "recent", "tags", "subscribe", "share", "toc", "note", "button"]) expect(post, w).toContain(`gb-widget-${w}`);
    expect(post).toContain('{{#get "posts" limit="5" filter="id:-{{id}}"}}'); expect(post).toContain('{{#get "tags" limit="all" include="count.posts" order="count.posts desc"}}'); expect(post).toContain('data-portal="signup"'); expect(post).not.toContain("data-members-form"); expect(post).toContain("{{@site.title}}");
    for (const n of ["X", "LinkedIn", "Facebook", "Threads", "Bluesky", "Reddit"]) expect(post, n).toContain(`>${n}</a>`);
    expect(post).toContain("A &lt;b&gt;note&lt;/b&gt;"); expect(post).not.toContain("<b>note</b>"); expect(post).toContain('href="#"'); expect(post).not.toContain("javascript:"); // hostile text/URLs neutralised
    expect(post.match(/<h2 class="gb-w-title">/g)!.length).toBe(4); // only widgets given a title get a heading; the TOC uses its own summary
  });
  it("draws share links as names, service logos, or both (default names)", () => {
    const share = (linkStyle?: string) => buildTheme(withSidebar({ widgets: [{ type: "share", ...(linkStyle ? { linkStyle } : {}) }] })).files.get("post.hbs") as string;
    const text = share(); expect(text).toContain('<p class="gb-share">'); expect(text).not.toMatch(/<a href="https:\/\/twitter[^>]*><svg/);
    const icons = share("icons"); expect(icons).toContain("gb-share-icons"); expect(icons).toMatch(/<a href="https:\/\/twitter[^>]*><svg[^>]*>.*?<\/svg><span class="gb-sr">X<\/span><\/a>/); expect(icons.match(/<p class="gb-share[^>]*>.*?<\/p>/)![0]).not.toContain(" · ");
    const both = share("both"); expect(both).toContain("gb-share-both"); expect(both).toMatch(/<\/svg>LinkedIn<\/a>/);
    for (const n of ["X", "LinkedIn", "Facebook", "Threads", "Bluesky", "Reddit"]) expect(icons, n).toContain(`>${n}</span></a>`);
  });
  it("offers the same choice on Post content and the author spotlight", () => {
    const b = createTheme("T", "t"); const pc = b.pages.post.find((x) => x.type === "post-content")!;
    const t1 = applyCommand(b, { op: "updateSection", page: "post", id: pc.id, settings: { shareStyle: "icons" } } as any);
    expect(buildTheme(t1).files.get("post.hbs") as string).toContain("gb-share-icons");
    const t2 = applyCommand(b, { op: "addSection", page: "home", type: "author-spotlight", settings: { linkStyle: "icons" } });
    const home = buildTheme(t2).files.get("home.hbs") as string; expect(home).toMatch(/twitter_url\}\}" rel="me noopener" target="_blank"><svg/); expect(home).toContain('<span class="gb-sr">X</span>');
  });
  it("offers text / icons / both on Team members, the author header and the profile authors list", () => {
    const b = createTheme("T", "t"); const items = [{ name: "Alex", x: "https://x.com/a", linkedin: "https://linkedin.com/in/a", website: "https://a.example", email: "a@a.example" }];
    const team = (linkStyle?: string) => buildTheme(applyCommand(b, { op: "addSection", page: "home", type: "team", settings: { items, ...(linkStyle ? { linkStyle } : {}) } })).files.get("home.hbs") as string;
    const t0 = team(); expect(t0).toContain('<p class="gb-member-links">'); expect(t0).not.toMatch(/gb-member-links[^>]*><a[^>]*><svg/); expect(t0).toContain(">LinkedIn</a>");
    const t1 = team("icons"); expect(t1).toContain("gb-ml-icons"); for (const n of ["X", "LinkedIn", "Website", "Email"]) expect(t1, n).toContain(`<span class="gb-sr">${n}</span></a>`); expect(t1).toMatch(/gb-member-links[^>]*><a[^>]*><svg/);
    const t2 = team("both"); expect(t2).toContain("gb-ml-both"); expect(t2).toMatch(/<\/svg>LinkedIn<\/a>/);
    const ah = (authorLinkStyle?: string) => { const t = createTheme("T", "t"); const h = t.pages.author.find((x) => x.type === "archive-header")!; return buildTheme(applyCommand(t, { op: "updateSection", page: "author", id: h.id, settings: authorLinkStyle ? { authorLinkStyle } : {} } as any)).files.get("author.hbs") as string; };
    const a0 = ah(); expect(a0).toMatch(/gb-ah-fact"><svg[^>]*>.*?<\/svg><a href="\{\{twitter_url\}\}"[^>]*>\{\{twitter\}\}<\/a>/); // default keeps today's look
    expect(ah("text")).not.toMatch(/gb-ah-fact"><svg[^>]*>.*?<\/svg><a href="\{\{(twitter|facebook)_url/);
    const a2 = ah("icons"); expect(a2).toContain('<span class="gb-sr">X</span>'); expect(a2).toContain('<span class="gb-sr">Facebook</span>'); expect(a2).not.toContain(">{{twitter}}</a>");
    const au = (linkStyle?: string) => buildTheme(applyCommand(b, { op: "addSection", page: "home", type: "authors-grid", settings: { style: "profile", ...(linkStyle ? { linkStyle } : {}) } })).files.get("home.hbs") as string;
    const u0 = au(); expect(u0).toMatch(/gb-aup-links">.*?<svg/); expect(u0).toContain('<span class="gb-sr">Facebook</span>'); // default: logos only, with an accessible name
    const u1 = au("text"); expect(u1).not.toMatch(/gb-aup-links">.*?<svg/); expect(u1).toContain(">Facebook</a>");
    expect(au("both")).toMatch(/<\/svg>Facebook<\/a>/);
  });
  it("offers shape and size for logo links on share and author links (default unchanged)", () => {
    const b = createTheme("T", "t"); const pc = b.pages.post.find((x) => x.type === "post-content")!;
    const post = (settings: object) => buildTheme(applyCommand(b, { op: "updateSection", page: "post", id: pc.id, settings } as any)).files.get("post.hbs") as string;
    expect(post({ shareStyle: "icons" })).not.toContain("gb-lk"); // defaults: no new classes
    const circle = post({ shareStyle: "icons", shareShape: "circle", shareSize: "large" });
    expect(circle).toMatch(/<p class="gb-share gb-share-icons gb-lkh-circle gb-lkz-large">/); expect((circle.match(/<a class="gb-lka"/g) || []).length).toBe(6);
    expect(post({ shareStyle: "both", shareShape: "square" })).toMatch(/gb-share-both gb-lkh-square gb-lkz-normal gb-lkb"/);
    expect(post({ shareStyle: "text", shareShape: "circle", shareSize: "large" })).not.toContain("gb-lk"); // names only: nothing to shape
    const side = buildTheme(withSidebar({ widgets: [{ type: "share", linkStyle: "icons", linkShape: "circle", linkSize: "small" }] })).files.get("post.hbs") as string; expect(side).toContain("gb-lkh-circle gb-lkz-small");
    const as = (settings: object) => buildTheme(applyCommand(b, { op: "addSection", page: "home", type: "author-spotlight", settings })).files.get("home.hbs") as string;
    expect(as({ linkStyle: "icons" })).not.toContain("gb-lk");
    const h = as({ linkStyle: "icons", linkShape: "square", linkSize: "large" }); expect(h).toContain("gb-as-facts gb-lkh-square gb-lkz-large"); expect((h.match(/<a class="gb-lka" href="\{\{(twitter|facebook)_url/g) || []).length).toBe(2);
    const css = buildTheme(b).files.get("assets/css/screen.css") as string; for (const c of [".gb-lkh-circle .gb-lka", ".gb-lkz-small .gb-ico", ".gb-lkz-large .gb-ico", ".gb-lkh-square .gb-lka", ".gb-lkb"]) expect(css, c).toContain(c);
  });
  it("draws real brand logos (filled), not stand-in glyphs, for networks Lucide lacks", () => {
    const icons = buildTheme(withSidebar({ widgets: [{ type: "share", linkStyle: "icons" }] })).files.get("post.hbs") as string;
    const svgFor = (href: string) => icons.match(new RegExp(`<a href="https://${href}[^>]*>(<svg[^>]*>.*?</svg>)`))![1];
    for (const host of ["www.threads.net", "bsky.app", "www.reddit.com"]) { const svg = svgFor(host.replace(/\./g, "\\.")); expect(svg, host).toContain('fill="currentColor"'); expect(svg, host).not.toContain("stroke"); expect(svg, host).toMatch(/<path d="M[^"]{80,}"\/>/); }
    const x = svgFor("twitter\\.com"); expect(x).toContain('fill="currentColor"'); expect(x).not.toContain("stroke"); expect(x).toContain("M14.234 10.162"); // X is the real X logo, not Lucide's Twitter bird
    expect(icons).not.toContain('<path d="M22 4s-.7 2.1-2 3.4'); // the old bird's path is gone
    expect(svgFor("www\\.facebook\\.com")).toContain('stroke="currentColor"'); // networks Lucide covers stay as they were
  });
  it("shows the X logo for X in every section that has X links", () => {
    const b = createTheme("T", "t"); const X = "M14.234 10.162"; const BIRD = "M22 4s-.7 2.1-2 3.4";
    const home = (type: string, settings: object) => buildTheme(applyCommand(b, { op: "addSection", page: "home", type, settings })).files.get("home.hbs") as string;
    const has = (h: string) => { expect(h).toContain(X); expect(h).not.toContain(BIRD); };
    has(home("social-links", { display: "icons", items: [{ network: "x", url: "https://x.com/a" }] }));
    has(home("author-spotlight", { linkStyle: "icons" })); has(home("authors-grid", { style: "profile" }));
    has(home("team", { linkStyle: "icons", items: [{ name: "A", x: "https://x.com/a" }] }));
    const ft = applyCommand(b, { op: "updateSection", id: b.footer.id, settings: { twitter: "https://x.com/a", socialStyle: "icons" } } as any);
    has([...buildTheme(ft).files.values()].filter((v) => typeof v === "string").join("\n")); // footer (global, so in every page's layout)
    const sb = buildTheme(applyCommand(b, { op: "addSection", page: "post", type: "share-bar", settings: {} })).files.get("post.hbs") as string; has(sb);
    const ah = buildTheme(b).files.get("author.hbs") as string; has(ah);
  });
  it("uses the same brand logos in the Social links section", () => {
    const b = createTheme("T", "t"); const items = ["mastodon", "bluesky", "threads", "tiktok", "pinterest"].map((network) => ({ network, url: `https://example.com/${network}` }));
    const home = buildTheme(applyCommand(b, { op: "addSection", page: "home", type: "social-links", settings: { display: "icons", items } })).files.get("home.hbs") as string;
    const links = home.match(/<a class="gb-soc"[^>]*>.*?<\/a>/g)!; expect(links.length).toBe(5);
    for (const l of links) { expect(l).toContain('fill="currentColor"'); expect(l).not.toContain("stroke"); }
  });
  it("controls side, stickiness and phone behaviour through classes", () => {
    const d = buildTheme(withSidebar()).files.get("post.hbs") as string; expect(d).toContain("gb-post-layout gb-side-right gb-sticky-side"); expect(d).not.toContain("gb-side-hide-phone");
    const c = buildTheme(withSidebar({ side: "left", sticky: false, phone: "hide" })).files.get("post.hbs") as string; expect(c).toContain("gb-post-layout gb-side-left"); expect(c).toContain("gb-side-hide-phone"); expect(c).not.toContain("gb-sticky-side");
    const toc = buildTheme(withSidebar({ tocPhone: "open", widgets: [{ type: "toc" }] })).files.get("post.hbs") as string; expect(toc).toContain('data-phone="open"'); expect(toc).toContain("On this page");
    const t0 = withSidebar(); expect(() => applyCommand(t0, { op: "updateSection", id: t0.pages.post.find((x) => x.type === "post-sidebar")!.id, settings: { tocPhone: "float" } })).toThrow();
    expect(() => withSidebar({ widgets: Array.from({ length: 9 }, () => ({ type: "note" })) })).toThrow(); // at most 8 widgets
  });
  it("stacks under the article on small screens, stays in view on large ones, and previews with real data", () => {
    const t = withSidebar(); const css = buildTheme(t).files.get("assets/css/screen.css") as string;
    expect(css).toContain(".gb-sticky-side .gb-sidebar{position:sticky;inset-block-start:var(--gb-sb-top,calc(var(--gb-hdr,0px) + 1.25rem))}"); expect(css).not.toContain("gb-unstick"); expect(css).not.toMatch(/gb-sidebar\{[^}]*max-height/); // never clip a tall sidebar behind an invisible scrollbar expect(css).toMatch(/@media\(max-width:900px\)\{\.gb-post-layout,\.gb-side-left\{grid-template-columns:minmax\(0,1fr\)/); expect(css).toContain(".gb-side-hide-phone .gb-sidebar{display:none}");
    const html = renderPage(t, "post"); expect(html).not.toMatch(/\{\{/); expect(html).toContain("Recent posts"); expect(html).toContain("Welcome to the new site"); expect(html).toContain("My Publication"); expect(html).toContain("Updates"); // sample recent posts, site name, topics
    expect(html).toContain("gb-post-layout");
    const tag = renderPage(withSidebar({ widgets: [{ type: "tags", title: "Tags" }] }), "post"); expect(tag).toContain('class="gb-tagcloud"'); expect(tag).toContain("/tag/updates/");
  });
  it("is used by the Blog and Magazine starters", () => {
    for (const id of ["blog", "magazine"]) { const t = createFromTemplate(id, "T", "t"); expect(t.pages.post.map((s) => s.type), id).toEqual(["post-header", "post-sidebar"]); }
    expect(createFromTemplate("starter", "T", "t").pages.post.map((s) => s.type)).toEqual(["post-header", "post-content"]);
  });
});

describe("photo credits", () => {
  const png = (w: number, h: number) => { const b = new Uint8Array(40); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
  const F = "c".repeat(32) + ".png", G = "d".repeat(32) + ".png", H = "e".repeat(32) + ".png";
  const assets = (f: string) => ({ [F]: { bytes: png(800, 600), ext: "png", credit: 'Photo by <Ann> "A" on Unsplash' }, [G]: { bytes: png(800, 600), ext: "png" }, [H]: { bytes: png(300, 200), ext: "png", credit: "Photo by Bo on Pexels" } } as any)[f];
  const theme = (patch: Record<string, unknown> = {}) => {
    let t = createTheme("T", "t"); t = applyCommand(t, { op: "updateSection", id: t.pages.home[0].id, settings: { image: `asset:${F}`, imageAlt: "x" } });
    t = applyCommand(t, { op: "addSection", page: "home", type: "split", settings: { image: `asset:${H}` } });
    t = applyCommand(t, { op: "addSection", page: "home", type: "gallery", settings: { items: [{ image: `asset:${F}`, alt: "a" }, { image: `asset:${G}`, alt: "b" }] } });
    return Object.keys(patch).length ? applyCommand(t, { op: "updateDesign", patch }) : t;
  };
  it("shows the stored credit under hero, split and gallery pictures, escaped, and only where one exists", () => {
    const home = buildTheme(theme(), { assets }).files.get("home.hbs") as string;
    expect(home).toContain('<p class="gb-credit">Photo by &lt;Ann&gt; &quot;A&quot; on Unsplash</p>'); expect(home).toContain('<p class="gb-credit">Photo by Bo on Pexels</p>'); expect(home).not.toContain("<Ann>");
    expect(home.match(/class="gb-credit"/g)!.length).toBe(3); // hero, split, and the one credited gallery picture (not the uncredited one)
    expect(home).toContain('data-credit="Photo by &lt;Ann&gt; &quot;A&quot; on Unsplash"'); // lightbox caption source
  });
  it("can be switched off for the whole theme, and external images have none", () => {
    expect(buildTheme(theme({ showCredits: false }), { assets }).files.get("home.hbs") as string).not.toMatch(/gb-credit|data-credit/);
    let t = createTheme("T", "t"); t = applyCommand(t, { op: "updateSection", id: t.pages.home[0].id, settings: { image: "https://e.com/x.jpg" } }); expect(buildTheme(t, { assets }).files.get("home.hbs") as string).not.toContain("gb-credit");
    expect(buildTheme(theme(), { assets }).files.get("assets/css/screen.css") as string).toContain(".gb-credit{");
  });
});

describe("button system options", () => {
  const css = (patch: object) => buildTheme(applyCommand(createTheme("B", "b"), { op: "updateDesign", patch: { button: patch } })).files.get("assets/css/screen.css") as string;
  it("pill/square corners, arrow and invert hover are emitted only when chosen", () => {
    expect(css({})).not.toMatch(/gb-btn::after|border-radius:999px|gb-btn\{border-radius:0/);
    expect(css({ corners: "pill" })).toContain(".gb-btn{border-radius:999px}");
    expect(css({ corners: "square" })).toContain(".gb-btn{border-radius:0}");
    const a = css({ arrow: true }); expect(a).toContain('.gb-btn::after{content:" →"}'); expect(a).toContain("[dir=rtl] .gb-btn::after");
    expect(css({ hover: "invert" })).toMatch(/\.gb-btn:hover\{filter:none;background:transparent/);
    expect(() => applyCommand(createTheme("B", "b"), { op: "updateDesign", patch: { button: { corners: "blob" } } })).toThrow();
  });
});

describe("per-button icons", () => {
  const hero = (settings: object, design: object = {}) => {
    let t = createTheme("I", "i"); t = applyCommand(t, { op: "addSection", page: "home", type: "hero", settings });
    if (Object.keys(design).length) t = applyCommand(t, { op: "updateDesign", patch: design });
    return buildTheme(t).files;
  };
  const home = (f: Map<string, string | Uint8Array>) => f.get("home.hbs") as string;
  it("places the icon before, after or alone, and an icon-only button keeps its label for screen readers", () => {
    const before = home(hero({ primaryLabel: "Go", primaryIcon: "arrow-right", primaryIconPos: "before" })); expect(before).toMatch(/<a class="gb-btn gb-has-ico"[^>]*><svg class="gb-ico gb-ico-dir"[^>]*aria-hidden="true"[^>]*>.*<\/svg>Go<\/a>/);
    const after = home(hero({ primaryLabel: "Go", primaryIcon: "download", primaryIconPos: "after" })); expect(after).toMatch(/Go<svg class="gb-ico"/);
    const only = home(hero({ primaryLabel: "Open in app", primaryIcon: "smartphone", primaryIconPos: "only" })); expect(only).toContain('gb-btn-only'); expect(only).toContain('<span class="gb-sr">Open in app</span>');
    expect(home(hero({ primaryLabel: "Plain" }))).not.toMatch(/<a class="gb-btn[^"]*"[^>]*><svg/);
  });
  it("rejects unknown icons, ships icon CSS (RTL mirrors directional icons) and drops the global arrow on buttons that have their own icon", () => {
    expect(() => applyCommand(applyCommand(createTheme("I", "i"), { op: "addSection", page: "home", type: "hero", settings: {} }), { op: "addSection", page: "home", type: "hero", settings: { primaryIcon: "<script>" } })).toThrow();
    const f = hero({ primaryLabel: "Go", primaryIcon: "star" }, { button: { arrow: true } }); const css = f.get("assets/css/screen.css") as string;
    expect(css).toContain("[dir=rtl] .gb-ico-dir{transform:scaleX(-1)}"); expect(css).toContain(".gb-has-ico::after{content:none}");
  });
  it("every shipped icon is plain SVG shapes (no script, handlers or external references)", async () => {
    const { ICONS } = await import("../src/icons.ts"); expect(Object.keys(ICONS).length).toBeGreaterThan(60);
    for (const [n, svg] of Object.entries(ICONS)) { expect(svg, n).toMatch(/^(<(path|circle|rect|line|polyline|polygon|ellipse)\b[^<>]*\/>)+$/); expect(svg, n).not.toMatch(/on\w+=|script|href|javascript:/i); }
  });
  it("icons work on form submits, pricing plans, tickets, donations and the header subscribe button too", () => {
    const page = (type: string, settings: object, page: "home" = "home") => buildTheme(applyCommand(createTheme("I", "i"), { op: "addSection", page, type, settings })).files.get("home.hbs") as string;
    expect(page("form", { submitIcon: "send", submitIconPos: "after" })).toMatch(/<button class="gb-btn gb-has-ico" type="submit">Send message<svg class="gb-ico gb-ico-dir"/);
    expect(page("pricing", { plans: [{ name: "P", price: "$1", period: "", features: [], buttonLabel: "Buy", buttonIcon: "shopping-cart", tierSlug: "pro", url: "", badge: "" }] })).toMatch(/<a class="gb-btn gb-has-ico" href="#\/portal\/signup\/pro" data-portal="signup\/pro"><svg[^>]*>.*<\/svg>Buy<\/a>/);
    expect(page("ticket-tiers", { items: [{ name: "G", price: "$5", buttonLabel: "Get", buttonIcon: "ticket", url: "/x/" }] })).toMatch(/gb-has-ico[^>]*><svg[^>]*>.*<\/svg>Get/);
    expect(page("donation", { amounts: [{ label: "$5", url: "/d/", icon: "heart" }] })).toMatch(/gb-has-ico[^>]*><svg[^>]*>.*<\/svg>\$5/);
    expect(page("newsletter", { buttonIcon: "mail" })).toMatch(/data-portal="signup"><svg/);
    const t = createTheme("I", "i"); const t2 = applyCommand(t, { op: "updateSection", id: t.header.id, settings: { subscribeIcon: "star", subscribeIconPos: "after" } });
    expect(buildTheme(t2).files.get("default.hbs") as string).toMatch(/data-portal="signup"[^>]*>Subscribe<svg class="gb-ico"/);
  });
});

describe("embeds and media in the newer sections", () => {
  const home = (type: string, settings: object) => buildTheme(applyCommand(createTheme("E", "e"), { op: "addSection", page: "home", type, settings })).files.get("home.hbs") as string;
  it("booking only embeds Calendly / Cal.com over https; anything else falls back to a plain link", async () => {
    const { bookingEmbed } = await import("../src/sections/commerce.ts");
    expect(bookingEmbed("https://calendly.com/me/intro")).toBe("https://calendly.com/me/intro"); expect(bookingEmbed("https://cal.com/me")).toBe("https://cal.com/me");
    for (const bad of ["http://calendly.com/me", "https://evil.example/calendly.com/me", "https://calendly.com.evil.example/me", "javascript:alert(1)", "https://calendly.com/", "nonsense"]) expect(bookingEmbed(bad), bad).toBeNull();
    expect(home("booking", { bookingUrl: "https://evil.example/x", embed: true })).not.toContain("<iframe"); expect(home("booking", { bookingUrl: "https://cal.com/me", embed: true })).toContain("<iframe");
  });
  it("audio sections accept only http(s) sources and never preload", () => {
    expect(home("audio-player", { src: "javascript:alert(1)" })).not.toContain("<audio"); expect(home("audio-player", { src: "data:audio/mp3;base64,AAAA" })).not.toContain("<audio");
    const ok = home("audio-player", { src: "https://example.com/a.mp3" }); expect(ok).toContain('<audio class="gb-au-el" controls preload="none" src="https://example.com/a.mp3">');
  });
  it("user text is escaped in the new sections (code, price list, directory-style fields)", () => {
    expect(home("code-snippet", { code: "<script>alert(1)</script>", language: "html" })).toContain("&lt;script&gt;");
    expect(() => applyCommand(createTheme("E", "e"), { op: "addSection", page: "home", type: "code-snippet", settings: { language: 'js"><script>' } })).toThrow();
    expect(home("price-list", { items: [{ group: "<b>g</b>", name: "<img src=x onerror=1>", text: "", price: "$1" }] })).not.toContain("<img src=x");
  });
});

describe("SEO helpers (FR-SEO-08/10)", () => {
  const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  it("adds BreadcrumbList structured data to posts, pages, tag and author pages only, and can be turned off", () => {
    const t = createTheme("S", "s");
    for (const [page, names] of [["post", ["My Publication", "Updates", "Welcome to the new site"]], ["page", ["My Publication", "Welcome to the new site"]], ["tag", ["My Publication", "Updates"]], ["author", ["My Publication", "Alex Rivera"]]] as const) {
      const b = ld(renderPage(t, page)).find((x) => x["@type"] === "BreadcrumbList"); expect(b, page).toBeTruthy(); expect(b.itemListElement.map((i: any) => i.name), page).toEqual(names); expect(b.itemListElement.map((i: any) => i.position)).toEqual(names.map((_, i) => i + 1));
    }
    for (const page of ["home", "posts", "error"] as const) expect(ld(renderPage(t, page)).some((x) => x["@type"] === "BreadcrumbList"), page).toBe(false);
    const off = applyCommand(t, { op: "updateDesign", patch: { seo: { breadcrumbs: false } } }); expect(ld(renderPage(off, "post")).some((x) => x["@type"] === "BreadcrumbList")).toBe(false);
  });
  it("FAQ sections emit valid FAQPage data that text cannot break out of, unless switched off", () => {
    let t = createTheme("S", "s");
    t = applyCommand(t, { op: "addSection", page: "home", type: "faq", settings: { items: [{ q: "Is </script><b>x</b> ok?", a: 'Yes, "quoted" {{lookup}} text' }] } });
    t = applyCommand(t, { op: "addSection", page: "home", type: "faq-groups", settings: { groups: [{ title: "G", items: [{ q: "Q2", a: "A2" }] }] } });
    const html = (buildTheme(t).files.get("home.hbs") as string); expect(html).not.toContain("</script><b>"); expect(html).not.toContain("{{lookup}}");
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])); expect(blocks).toHaveLength(2);
    expect(blocks[0].mainEntity[0]).toMatchObject({ name: "Is </script><b>x</b> ok?", acceptedAnswer: { text: 'Yes, "quoted" {{lookup}} text' } }); expect(blocks[1].mainEntity[0].name).toBe("Q2");
    const off = applyCommand(t, { op: "updateDesign", patch: { seo: { faqSchema: false } } }); expect(buildTheme(off).files.get("home.hbs") as string).not.toContain("FAQPage");
  });
  it("ships robots.txt only when set, fills the site address, and drops the sitemap line when there is no site", () => {
    const robots = "User-agent: *\nSitemap: %SITE_URL%/sitemap.xml\nDisallow: /ghost/";
    const t = applyCommand(createTheme("S", "s"), { op: "updateDesign", patch: { seo: { robots } } });
    expect(buildTheme(createTheme("S", "s")).files.has("robots.txt")).toBe(false);
    expect(buildTheme(t, { siteUrl: "https://blog.example.com/" }).files.get("robots.txt")).toBe("User-agent: *\nSitemap: https://blog.example.com/sitemap.xml\nDisallow: /ghost/\n");
    expect(buildTheme(t).files.get("robots.txt")).toBe("User-agent: *\nDisallow: /ghost/\n");
    expect(() => applyCommand(createTheme("S", "s"), { op: "updateDesign", patch: { seo: { robots: "bad\u0000text" } } })).toThrow();
  });
  it("sends a link left empty (or set to #) to the home page instead of nowhere", () => {
    let t = createTheme("S", "s"); t = applyCommand(t, { op: "addSection", page: "home", type: "hero", settings: { primaryLabel: "Go", primaryUrl: "" } });
    const home = String(buildTheme(t).files.get("home.hbs")); expect(home).toContain('href="/">Go'); expect(home).not.toContain('href="#">Go'); expect(buildTheme(t).warnings.join(" ")).not.toMatch(/still point/);
    t = applyCommand(t, { op: "updateSection", id: t.pages.home.filter((x) => x.type === "hero").pop()!.id, settings: { primaryUrl: "/real/" } }); expect(buildTheme(t).warnings.join(" ")).not.toMatch(/still point/);
  });
});

describe("show-in-editor targeting (FR-SEO-05)", () => {
  const add = (t: ReturnType<typeof createTheme>, type: string, settings: object) => applyCommand(t, { op: "addSection", page: "home", type, settings });
  it("finds the section whose button has text but no address, and ignores buttons that are fine or hidden", () => {
    let t = createTheme("F", "f"); expect(findSectionFor(t, "home", "placeholder_link")).toBeNull();
    t = add(t, "hero", { primaryLabel: "Go", primaryUrl: "/ok/", secondaryLabel: "", secondaryUrl: "" }); expect(findSectionFor(t, "home", "placeholder_link")).toBeNull(); // empty label = not rendered
    t = add(t, "cta", { buttonLabel: "Join", buttonUrl: "" }); const hit = findSectionFor(t, "home", "placeholder_link"); expect(hit?.id).toBe(t.pages.home.filter((s) => s.type === "cta").pop()!.id);
    t = add(t, "split", { buttonLabel: "More", buttonUrl: "#" }); expect(findSectionFor(t, "home", "placeholder_link")!.id).toBe(hit!.id); // first one wins
  });
  it("finds placeholder links inside list items, and images without a description", () => {
    let t = createTheme("F", "f"); t = add(t, "pricing", { plans: [{ name: "P", price: "$1", period: "", features: [], buttonLabel: "Buy", tierSlug: "", url: "", badge: "" }] });
    expect(findSectionFor(t, "home", "placeholder_link")?.id).toBe(t.pages.home.filter((s) => s.type === "pricing").pop()!.id);
    t = add(t, "image", { image: "https://example.com/a.png", alt: "" }); expect(findSectionFor(t, "home", "img_alt_missing")?.id).toBe(t.pages.home.filter((s) => s.type === "image").pop()!.id);
    t = applyCommand(t, { op: "updateSection", id: t.pages.home.filter((s) => s.type === "image").pop()!.id, settings: { alt: "A chart" } }); expect(findSectionFor(t, "home", "img_alt_missing")).toBeNull();
  });
  it("looks at the page's own sections first, then the header and footer", () => {
    let t = createTheme("F", "f"); t = applyCommand(t, { op: "updateSection", id: t.header.id, settings: { subscribeLabel: "Join", logoImage: "" } });
    expect(findSectionFor(t, "post", "placeholder_link")).toBeNull(); // header's subscribe button has its own fixed address
    expect(findSectionFor(t, "posts", "img_alt_missing")).toBeNull();
  });
});

describe("404 page reports missing addresses", () => {
  it("only deployed themes with a public editor URL send the beacon, and only for real 404s", () => {
    const t = createTheme("M", "m"); const f = (o: object) => buildTheme(t, o).files.get("error.hbs") as string;
    expect(f({})).not.toContain("sendBeacon"); expect(f({ preview: true, formEndpoint: "" })).not.toContain("sendBeacon");
    const live = f({ formEndpoint: "https://editor.example.com" }); expect(live).toContain('sendBeacon("https://editor.example.com/e/missing"'); expect(live).toContain("{{statusCode}}===404");
    expect(f({ formEndpoint: 'https://x.example/"><script>' })).not.toContain("<script>alert"); expect(buildTheme(t, { formEndpoint: 'https://a.example/x"y' }).files.get("error.hbs")).not.toContain('x"y');
    for (const other of ["home.hbs", "post.hbs"]) expect(buildTheme(t, { formEndpoint: "https://editor.example.com" }).files.get(other) as string).not.toContain("e/missing");
  });
});

describe("alt text targets", () => {
  it("lists only images that are set, have an alt field, and are undescribed, even inside lists; writes them back without touching other settings", async () => {
    const { missingAlts, altCommands } = await import("../src/index.ts");
    let t = createTheme("A", "a"); const ids = () => t.pages.home.at(-1)!.id;
    t = applyCommand(t, { op: "addSection", page: "home", type: "split", settings: { title: "S", image: "asset:" + "a".repeat(32) + ".png", imageAlt: "  " } });
    t = applyCommand(t, { op: "addSection", page: "home", type: "cta", settings: {} });
    t = applyCommand(t, { op: "addSection", page: "home", type: "cards", settings: { items: [{ image: "https://example.com/i.png", title: "T", text: "", link: "" }] } });
    const found = missingAlts(t); expect(found.map((f) => f.altKey)).toEqual(["imageAlt"]); expect(found[0].ref).toContain("asset:");
    const cmds = altCommands(t, [{ target: found[0], alt: "A chart" }]); expect(cmds).toHaveLength(1); expect(cmds[0].settings.imageAlt).toBe("A chart"); expect(cmds[0].settings.title).toBe("S");
    t = applyCommand(t, cmds[0]); expect(missingAlts(t)).toEqual([]); void ids;
  });
});

describe("cookie consent (FR-SEO-11)", () => {
  const withConsent = (c: object = {}) => buildTheme(applyCommand(createTheme("C", "c"), { op: "updateDesign", patch: { consent: { enabled: true, ...c } } })).files;
  it("is absent unless switched on", () => {
    const f = buildTheme(createTheme("C", "c")).files; const def = f.get("default.hbs") as string;
    expect(def).not.toContain("gtag"); expect(def).not.toContain("data-gb-consent"); expect(f.get("assets/css/screen.css") as string).not.toContain(".gb-consent{");
  });
  it("denies everything before Ghost's own code injection can run, shows an escaped banner, and can't be broken out of", () => {
    const f = withConsent({ text: '</p><script>alert(1)</script> "x"', accept: "OK", reject: "No", policyLabel: "Privacy", policyUrl: "javascript:alert(1)" }); const def = f.get("default.hbs") as string;
    expect(def.indexOf('gtag("consent","default"')).toBeGreaterThan(-1); expect(def.indexOf('gtag("consent","default"')).toBeLessThan(def.indexOf("{{ghost_head}}"));
    for (const k of ["ad_storage", "analytics_storage", "ad_user_data", "ad_personalization"]) expect(def).toContain(`${k}:"denied"`);
    expect(def).toContain("data-gb-consent-accept>OK<"); expect(def).toContain("data-gb-consent-reject>No<"); expect(def).not.toContain("<script>alert(1)"); expect(def).not.toContain('href="javascript:');
    expect(f.get("assets/css/screen.css") as string).toContain(".gb-consent{"); expect(f.get("assets/js/main.js") as string).toContain("data-gb-consent");
  });
  it("is a banner that starts hidden (no JavaScript, no banner and nothing granted)", () => { expect(withConsent().get("default.hbs") as string).toMatch(/<div class="gb-consent" data-gb-consent[^>]* hidden>/); });
});

describe("heading fixes (FR-SEO-07)", () => {
  it("keeps the first H1 and demotes the rest; promotes the first titled section when there is none; never touches untitled or level-less sections", async () => {
    const { headingCommands } = await import("../src/index.ts"); let t = createTheme("H", "h");
    for (const home of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: home.id });
    const add = (type: string, settings: object) => { t = applyCommand(t, { op: "addSection", page: "home", type, settings }); return t.pages.home.at(-1)!.id; };
    const a = add("hero", { title: "A", titleLevel: 1 }), b = add("hero", { title: "B", titleLevel: 1 }), c = add("cta", { title: "C", titleLevel: 1 }); add("hero", { title: "", titleLevel: 1 }); add("spacer", {});
    const fix = headingCommands(t, "home", "h1_multiple"); expect(fix.commands.map((x) => x.id)).toEqual([b, c]); expect(fix.commands.every((x) => x.settings.titleLevel === 2)).toBe(true); expect(fix.notes[0]).toMatch(/“B”/); void a;
    const none = headingCommands(t, "home", "h1_missing"); expect(none.commands).toEqual([]); // already has an H1
    let u = createTheme("H", "h"); for (const home of [...u.pages.home]) u = applyCommand(u, { op: "removeSection", page: "home", id: home.id });
    u = applyCommand(u, { op: "addSection", page: "home", type: "features", settings: { title: "Why", titleLevel: 2 } }); u = applyCommand(u, { op: "addSection", page: "home", type: "cta", settings: { title: "Join", titleLevel: 2 } });
    const up = headingCommands(u, "home", "h1_missing"); expect(up.commands).toHaveLength(1); expect(up.commands[0]).toMatchObject({ id: u.pages.home[0].id, settings: { titleLevel: 1 } });
    expect(headingCommands(createTheme("E", "e"), "error", "h1_missing").commands).toEqual([]);
    const { findSectionFor } = await import("../src/index.ts"); expect(findSectionFor(t, "home", "h1_multiple")?.id).toBe(b); expect(findSectionFor(u, "home", "h1_missing")?.id).toBe(u.pages.home[0].id); expect(findSectionFor(t, "home", "h1_missing")).toBeNull();
  });
});

describe("backgrounds, tabs and expandable features (M5)", () => {
  const page = (type: string, settings: object = {}) => buildTheme(applyCommand(createTheme("T", "t"), { op: "addSection", page: "home", type, settings })).files;
  it("glow, dots and grid backgrounds are plain CSS classes that exist in the stylesheet", () => {
    for (const bg of ["glow", "dots", "grid"]) { const f = page("text", { background: bg }); expect(f.get("home.hbs") as string).toContain(`gb-bg-${bg}`); expect(f.get("assets/css/screen.css") as string).toContain(`.gb-bg-${bg}{`); }
    expect(() => page("text", { background: "plasma" })).toThrow();
  });
  it("tabs render every panel (so no-JS visitors and search engines see all of it), with correct ARIA and a tablist that only the script reveals", () => {
    const html = page("tabs", {}).get("home.hbs") as string;
    expect(html).toMatch(/<div class="gb-tablist" role="tablist"[^>]* hidden>/); expect((html.match(/role="tab"/g) ?? []).length).toBe(3); expect((html.match(/role="tabpanel"/g) ?? []).length).toBe(3);
    expect(html).toContain('aria-selected="true" tabindex="0"'); expect(html).toMatch(/aria-controls="gb-panel-[^"]+-1"/); expect(html).toMatch(/aria-labelledby="gb-tab-[^"]+-2"/);
    expect(page("tabs", {}).get("assets/js/main.js") as string).toContain("[data-gb-tabs]");
    expect(() => page("tabs", { items: [{ label: "Only", title: "", text: "" }] })).toThrow(); // at least two
  });
  it("expandable features use native details/summary, open the first by default, and escape their text", () => {
    const html = page("feature-accordion", { items: [{ icon: "", title: "<b>x</b>", text: "{{evil}}" }, { icon: "", title: "Two", text: "" }] }).get("home.hbs") as string;
    expect(html).toMatch(/<details class="gb-acc-i" open>/); expect((html.match(/<details/g) ?? []).length).toBe(2); expect(html).not.toContain("<b>x</b>"); expect(html).not.toContain("{{evil}}");
    expect(page("feature-accordion", { openFirst: false }).get("home.hbs") as string).not.toContain(" open>"); expect(page("feature-accordion", { single: true }).get("home.hbs") as string).toContain("data-gb-single");
  });
});

describe("colour contrast warnings", () => {
  it("passes the default palette and every starter, and explains which pair fails when a colour is too pale", async () => {
    const { contrastWarnings, TEMPLATES, createFromTemplate } = await import("../src/index.ts");
    expect(contrastWarnings(createTheme("C", "c").design)).toEqual([]);
    for (const tpl of TEMPLATES) expect(contrastWarnings(createFromTemplate(tpl.id, "C", "c").design), tpl.id).toEqual([]);
    const bad = contrastWarnings({ ...createTheme("C", "c").design, muted: "#bbbbbb", brand: "#ffee00", text: "#cccccc" }); const ids = bad.map((w) => w.id);
    expect(ids).toEqual(expect.arrayContaining(["text-bg", "muted-bg", "muted-surface"])); expect(ids).not.toContain("brand-bg"); // a pale brand is darkened for links by the theme itself expect(bad.find((w) => w.id === "muted-bg")!.message).toMatch(/Muted text on background: 1\.\d+:1 \(needs 4\.5:1\)/);
    expect(contrastWarnings({ ...createTheme("C", "c").design, brand: "#808080" }).map((w) => w.id)).not.toContain("button-text"); // white or black always reads on it
    const dark = contrastWarnings({ ...createTheme("C", "c").design, dark: { bg: "#0f1115", text: "#e5e7eb", muted: "#2a2a2a", surface: "#181b21" } }); expect(dark.map((w) => w.id)).toContain("dark-muted");
    expect(contrastWarnings({ ...createTheme("C", "c").design, darkMode: "off", dark: { bg: "#000000", text: "#010101", muted: "#020202", surface: "#030303" } }).some((w) => w.id.startsWith("dark"))).toBe(false); // dark colours don't matter when dark mode is off
    expect(contrastWarnings({ ...createTheme("C", "c").design, brand: "not a colour" })).toEqual([]); // never throws on bad input
  });
});

describe("header and footer layouts (M5)", () => {
  const home = (hs: object, fs: object) => { let t = createTheme("L", "l"); t = applyCommand(t, { op: "updateSection", id: t.header.id, settings: hs }); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings: fs }); return buildTheme(t).files; };
  it("defaults keep the current look; each layout adds its class and CSS; unknown layouts are refused", () => {
    const d = home({}, {}); const def = d.get("default.hbs") as string; expect(def).toContain("gb-hl-left"); expect(def).toContain("gb-fl-simple"); expect(def).not.toContain("gb-fnews");
    for (const h of ["center", "stacked"]) { const f = home({ layout: h }, {}); expect(f.get("default.hbs") as string).toContain(`gb-hl-${h}`); expect(f.get("assets/css/screen.css") as string).toContain(`.gb-hl-${h} `); }
    for (const l of ["centered", "columns", "newsletter"]) { const f = home({}, { layout: l }); expect(f.get("default.hbs") as string).toContain(`gb-fl-${l}`); expect(f.get("assets/css/screen.css") as string).toMatch(new RegExp(`\\.gb-fl-${l}[ ,]`)); }
    expect(() => home({ layout: "diagonal" }, {})).toThrow(); expect(() => home({}, { layout: "huge" })).toThrow();
  });
  it("the newsletter footer uses Ghost's own members form (no editor needed) with a labelled input, and escapes its text", () => {
    const html = home({}, { layout: "newsletter", newsletterTitle: "<b>Join</b>", newsletterText: "{{x}}" }).get("default.hbs") as string;
    expect(html).toContain('data-portal="signup"'); expect(html).not.toContain("data-members-form"); expect(html).not.toContain("<b>Join</b>"); expect(html).not.toContain("{{x}}");
  });
});

describe("custom page templates (Ghost custom-*.hbs, FR-DS-04)", () => {
  const add = (t: ReturnType<typeof createTheme>, name: string) => applyCommand(t, { op: "addTemplate", name });
  it("adds named templates with unique slugs, each starting with a heading and the page body, and keeps names and pages in sync", () => {
    let t = createTheme("T", "t"); t = add(t, "Landing page"); t = add(t, "Landing page"); t = add(t, "Über uns!");
    expect(Object.keys(t.customTemplates)).toEqual(["landing-page", "landing-page-2", "uber-uns"]); expect(t.customTemplates["uber-uns"].name).toBe("Über uns!");
    expect(t.pages["custom-landing-page" as "home"].map((s) => s.type)).toEqual(["post-header", "post-content"]);
    t = applyCommand(t, { op: "renameTemplate", slug: "uber-uns", name: "About" }); expect(t.customTemplates["uber-uns"].name).toBe("About");
    t = applyCommand(t, { op: "removeTemplate", slug: "landing-page-2" }); expect(Object.keys(t.customTemplates)).toEqual(["landing-page", "uber-uns"]); expect("custom-landing-page-2" in t.pages).toBe(false);
    expect(() => applyCommand(t, { op: "removeTemplate", slug: "nope" })).toThrow(/not found/); expect(() => applyCommand(t, { op: "addTemplate", name: "   " })).toThrow();
    let many = createTheme("T", "t"); for (let i = 0; i < 12; i++) many = add(many, `T${i}`); expect(() => add(many, "One too many")).toThrow(/At most 12/);
  });
  it("sections are added to, moved on and removed from a template like any page, and only sections that fit a page are allowed", () => {
    let t = add(createTheme("T", "t"), "Landing"); const key = "custom-landing" as const;
    t = applyCommand(t, { op: "addSection", page: key, type: "hero", settings: { title: "Hi" } }); expect(t.pages[key as "home"].at(-1)!.type).toBe("hero");
    expect(() => applyCommand(t, { op: "addSection", page: key, type: "post-feed" })).toThrow(/cannot be placed/); // a blog list is not a page section
    const id = t.pages[key as "home"].at(-1)!.id; t = applyCommand(t, { op: "moveSection", page: key, id, index: 0 }); expect(t.pages[key as "home"][0].id).toBe(id);
    t = applyCommand(t, { op: "updateSection", id, settings: { title: "Changed" } }); expect(t.pages[key as "home"][0].settings.title).toBe("Changed");
    t = applyCommand(t, { op: "removeSection", page: key, id }); expect(t.pages[key as "home"].some((s) => s.id === id)).toBe(false);
    expect(() => applyCommand(t, { op: "addSection", page: "custom-missing", type: "hero" })).toThrow(/no "custom-missing" page/);
  });
  it("builds custom-<slug>.hbs with the layout hook, a post block and no brand override unless set; a brand gives white or black button text", () => {
    let t = add(createTheme("T", "t"), "Landing"); let f = buildTheme(t).files; const tpl = f.get("custom-landing.hbs") as string;
    expect(tpl.startsWith("{{!< default}}")).toBe(true); expect(tpl).toContain("{{#post}}"); expect(tpl).not.toContain("--gb-brand:");
    t = applyCommand(t, { op: "setTemplateBrand", slug: "landing", brand: "#fde047" }); expect(buildTheme(t).files.get("custom-landing.hbs") as string).toContain("<style>:root{--gb-brand:#fde047;--gb-on-brand:#000000}</style>");
    t = applyCommand(t, { op: "setTemplateBrand", slug: "landing", brand: "#1e3a8a" }); expect(buildTheme(t).files.get("custom-landing.hbs") as string).toContain("--gb-on-brand:#ffffff");
    expect(() => applyCommand(t, { op: "setTemplateBrand", slug: "landing", brand: "red" })).toThrow(); t = applyCommand(t, { op: "setTemplateBrand", slug: "landing", brand: "" }); expect(buildTheme(t).files.get("custom-landing.hbs") as string).not.toContain("--gb-brand:");
    expect(buildTheme(t).files.has("custom-landing.hbs")).toBe(true); expect(buildTheme(applyCommand(t, { op: "removeTemplate", slug: "landing" })).files.has("custom-landing.hbs")).toBe(false);
  });
  it("shows no body if every section was removed (an empty post block keeps Ghost happy), with a warning", () => {
    let t = add(createTheme("T", "t"), "Empty"); for (const s of [...t.pages["custom-empty" as "home"]]) t = applyCommand(t, { op: "removeSection", page: "custom-empty", id: s.id });
    const b = buildTheme(t); expect(b.files.get("custom-empty.hbs") as string).toContain("{{#post}}"); expect(b.warnings.join(" ")).toMatch(/Template “Empty”: no Post content section, so the page body is not shown/); expect(b.files.get("custom-empty.hbs") as string).toContain("{{#post}}{{/post}}"); expect(b.files.get("custom-empty.hbs") as string).not.toContain("gb-prose");
  });
  it("previews a template with real helpers, and a theme without templates is unchanged", () => {
    let t = add(createTheme("T", "t"), "Landing"); t = applyCommand(t, { op: "addSection", page: "custom-landing", type: "hero", settings: { title: "Custom landing hero" } });
    expect(renderPage(t, "custom-landing")).toContain("Custom landing hero"); const plain = buildTheme(createTheme("T", "t")).files; expect([...plain.keys()].some((k) => k.startsWith("custom-"))).toBe(false);
  });
  it("rejects a hand-edited theme whose templates and pages disagree", async () => {
    const { Theme } = await import("../src/index.ts"); const t = add(createTheme("T", "t"), "Landing"); const bad1 = structuredClone(t) as any; delete bad1.customTemplates.landing; expect(Theme.safeParse(bad1).success).toBe(false);
    const bad2 = structuredClone(t) as any; delete bad2.pages["custom-landing"]; expect(Theme.safeParse(bad2).success).toBe(false); const bad3 = structuredClone(t) as any; bad3.pages["evil/../x"] = []; expect(Theme.safeParse(bad3).success).toBe(false);
  });
});

describe("site icons: web manifest and SVG monogram (FR-GH-08)", () => {
  const files = (icons: object) => buildTheme(applyCommand(createTheme("Garden Notes", "g"), { op: "updateDesign", patch: { icons } }), { routesApplied: true }).files;
  it("adds nothing by default", () => {
    const f = files({}); expect(f.has("manifest.hbs") || f.has("assets/icon.svg")).toBe(false); expect(f.get("default.hbs") as string).not.toMatch(/rel="manifest"|image\/svg\+xml/); expect(f.get("routes.yaml") as string).not.toContain("webmanifest");
  });
  it("the manifest is a custom route with the right type, linked from every page, built from the site's own values", () => {
    const f = files({ webManifest: true }); expect(f.get("routes.yaml") as string).toContain("/manifest/:\n    template: manifest\n    content_type: application/manifest+json");
    expect(f.get("default.hbs") as string).toContain('<link rel="manifest" href="/manifest/">'); const m = f.get("manifest.hbs") as string; expect(m).toContain('"name":"{{@site.title}}"'); expect(m).toContain("{{#if @site.icon}}"); expect(m).not.toContain("{{{"); // escaped, never raw
    const filled = JSON.parse(m.replace(/\{\{@site\.title\}\}/g, "Garden Notes").replace(/\{\{@site\.description\}\}/g, "Notes").replace(/\{\{#if @custom\.brand_color\}\}\{\{@custom\.brand_color\}\}\{\{else\}\}(#[0-9a-f]{6})\{\{\/if\}\}/i, "$1").replace(/\{\{#if @site\.icon\}\}/, "").replace(/\{\{@site\.icon\}\}/, "/icon.png").replace(/\{\{\/if\}\}/, ""));
    expect(filled).toMatchObject({ name: "Garden Notes", start_url: "/", icons: [{ src: "/icon.png", sizes: "512x512" }] });
  });
  it("the SVG monogram uses the brand and a readable letter colour, defaults to the theme's first letter, and cannot carry markup", () => {
    const f = files({ svg: "monogram" }); const svg = f.get("assets/icon.svg") as string; expect(svg).toContain('fill="#4f46e5"'); expect(svg).toContain(">G<"); expect(svg).toContain('fill="#ffffff"'); expect(f.get("default.hbs") as string).toContain('<link rel="icon" type="image/svg+xml" href="{{asset "icon.svg"}}">');
    expect(files({ svg: "monogram", letter: "ab" }).get("assets/icon.svg") as string).toContain(">AB<"); expect(() => files({ svg: "monogram", letter: "<s" })).toThrow();
    const yellow = buildTheme(applyCommand(applyCommand(createTheme("Zed", "z"), { op: "updateDesign", patch: { brand: "#fde047", icons: { svg: "monogram" } } }), { op: "rename", name: "Zed" })).files.get("assets/icon.svg") as string; expect(yellow).toContain('fill="#000000"'); // dark letter on a pale brand
  });
});

describe("tag colours and icons on post cards (FR-GH-05)", () => {
  const home = (settings: object) => buildTheme(applyCommand(createTheme("T", "t"), { op: "addSection", page: "home", type: "post-feed", index: 0, settings })).files.get("home.hbs") as string;
  it("is off by default", () => { expect(home({})).not.toContain("gb-tagpill"); });
  it("shows the tag pill painted with the tag's own colour, and the tag image as an icon", () => {
    const h = home({ showTag: true, tagIcon: true });
    expect(h).toMatch(/class="gb-tagpill( gb-tagpill-i)?"/); expect(h).toContain("--gb-tag:{{accent_color}}"); expect(h).toContain("gb-tagicon");
  });
});

describe("default meta description (SEO audit)", () => {
  it("adds a description for blog, tag and author pages only when Ghost has none, and never in the editor preview", () => {
    const live = String(buildTheme(createTheme("S", "s")).files.get("default.hbs"));
    expect(live).toContain('{{#unless meta_description}}{{#is "home, post, page, error"}}{{else}}<meta name="description"'); expect(live.indexOf("{{#unless meta_description}}")).toBeLessThan(live.indexOf("{{ghost_head}}"));
    expect(String(buildTheme(createTheme("S", "s"), { preview: true }).files.get("default.hbs"))).not.toContain("meta_description");
  });
});

describe("web manifest link", () => {
  it("is added only when the live routes file has the manifest route", () => {
    const t = applyCommand(createTheme("S", "s"), { op: "updateDesign", patch: { icons: { webManifest: true } } });
    const link = (o: object) => String(buildTheme(t, o).files.get("default.hbs")).includes('rel="manifest"');
    expect(link({ routesApplied: true })).toBe(true); expect(link({ routesApplied: true, manifestRouted: true })).toBe(true);
    expect(link({ routesApplied: true, manifestRouted: false })).toBe(false); // routes applied earlier, without the manifest route: it would 404
    expect(link({})).toBe(false);
  });
});

describe("blog page main heading", () => {
  it("the starter's blog page has an H1 (the feed title) with post titles one level below, and Fix in theme can set it on older themes", () => {
    const t = createTheme("B", "b"); const feed = t.pages.posts[0]; expect(feed.settings).toMatchObject({ title: "All posts", titleLevel: 1 });
    const html = String(buildTheme(t).files.get("index.hbs")); expect(html).toContain('<h1 class="gb-title'); expect(html).toContain('<h2 class="gb-post-title">');
    const old = applyCommand(t, { op: "updateSection", id: feed.id, settings: { titleLevel: 2 } } as any);
    expect(String(buildTheme(old).files.get("index.hbs"))).not.toContain("<h1");
    expect(headingCommands(old, "posts", "h1_missing").commands).toEqual([{ op: "updateSection", id: feed.id, settings: { titleLevel: 1 } }]);
  });
});
