import { describe, it, expect } from "vitest";
import { createFromTemplate, createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const out = (type: string, settings: object = {}, page: any = "home") => {
  let t = createTheme("P", "p"); for (const s of [...(t.pages[page as "home"] as any[])]) t = applyCommand(t, { op: "removeSection", page, id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page, type, settings } as any); const files = buildTheme(t, { preview: true }).files;
  return { html: renderPage(t, page, { files }), tpl: String(files.get(page === "home" ? "home.hbs" : `${page}.hbs`) ?? "") };
};
describe("the original sections, polished", () => {
  it("section headings can carry an eyebrow and a sentence, and sit left or centred, in every section that has a title", () => {
    for (const type of ["features", "pricing", "faq", "testimonials", "steps", "logos", "gallery", "team", "timeline", "comparison", "checklist", "social-links", "contact-info", "cards", "stats", "video"]) {
      const h = out(type, { title: "A title", eyebrow: "Eyebrow here", subtitle: "A sentence here.", headAlign: "start" }).html;
      expect(h, type).toContain("Eyebrow here"); expect(h, type).toContain('class="gb-sub"'); expect(h, type).toContain("gb-sh gb-align-start");
    }
    expect(out("faq", { title: "T" }).html).toMatch(/<h2 class="gb-title gb-align-center"/); // no eyebrow or sentence: the heading is as before
  });
  it("features: icons from the icon set (letters and emoji still work), layouts and shapes", () => {
    const f = out("features", {}).html; expect(f).toContain("<svg"); expect(f).toContain("gb-fis-circle");
    const e = out("features", { layout: "row", iconStyle: "square", items: [{ markIcon: "", icon: "★", title: "A", text: "b" }] }).html; expect(e).toContain("★"); expect(e).toContain("gb-fl-row"); expect(e).toContain("gb-fis-square"); expect(e.replace(/<header[\s\S]*?<\/header>/, "")).not.toContain("<svg");
  });
  it("pricing, faq, cta, newsletter", () => {
    const p = out("pricing", { plans: [{ name: "X", description: "For one", price: "$1", period: "", features: ["a"], buttonLabel: "Go", badge: "Top" }] }).html; expect(p).toContain("gb-plan-hl"); expect(p).toContain("For one");
    const q = out("faq", { style: "boxed", columns: 2, openFirst: true }).html; expect(q).toContain("gb-faqs-boxed"); expect(q).toContain("gb-faqc-2"); expect(q).toMatch(/<details class="gb-faq-item" open>/); expect((q.match(/class="gb-faq-item"/g) ?? []).length + 1).toBeGreaterThanOrEqual(4);
    const c = out("cta", { layout: "split", secondaryLabel: "More", eyebrow: "E" }).html; expect(c).toContain("gb-ctl-split"); expect(c).toContain("gb-btn-ghost"); expect(c).toContain("gb-eyebrow");
    const n = out("newsletter", { layout: "panel", note: "No spam." }).html; expect(n).toContain("gb-ctl-panel"); expect(n).toContain("No spam."); expect(n).toContain('data-portal="signup"'); expect(n).not.toContain("data-members-form");
  });
  it("testimonials, stats, steps", () => {
    const t = out("testimonials", { quoteMark: true, showStars: true, layout: "big", items: [{ quote: "Q", name: "Ann", role: "", avatar: "", stars: 4 }] }).html; expect(t).toContain("gb-tml-big"); expect(t).toContain("gb-tm-q"); expect(t).toContain('aria-label="4 / 5"'); expect(t).toContain("gb-who-ini");
    const s = out("stats", { layout: "cards", items: [{ value: "9", label: "L", note: "n" }] }).html; expect(s).toContain("gb-stl-cards"); expect(s).toContain("gb-st-note");
    expect(out("steps", { layout: "line" }).html).toContain("gb-stp-line");
  });
  it("gallery, split, team, timeline, comparison, text, banner, form, quote, callout, image, divider, social links, checklist, contact details", () => {
    const g = out("gallery", { ratio: "square", gap: "large", captions: true, items: [{ image: "https://x.test/a.jpg", alt: "A", caption: "Cap" }] }).html; expect(g).toContain("gb-gar-square"); expect(g).toContain("gb-gag-large"); expect(g).toContain("Cap"); expect(out("gallery", {}).html).toContain("gb-gal-ph");
    const sp = out("split", { points: ["One", "Two"], secondaryLabel: "S", imageShape: "round", copyAlign: "top", buttonLabel: "B" }).html; expect(sp).toContain("gb-split-pts"); expect(sp).toContain("gb-sps-round"); expect(sp).toContain("gb-spa-top"); expect(sp).toContain("gb-btn-ghost");
    const tm = out("team", { items: [{ name: "A", role: "", photo: "", bio: "", x: "https://x.com/a", linkedin: "", website: "", email: "a@b.co" }] }).html; expect(tm).toContain("https://x.com/a"); expect(tm).toContain("mailto:a@b.co");
    expect(out("timeline", { layout: "alternating" }).html).toContain("gb-tll-alternating");
    const c = out("comparison", { zebra: true }).html; expect(c).toContain("gb-table-zebra"); expect(c).toContain("gb-cmp-hl");
    expect(out("text", { columns: 2, size: "large" }).html).toMatch(/gb-txs-large gb-txc-2/); expect(out("banner", { tone: "dark" }).html).toContain("gb-bnt-dark");
    expect(out("form", { style: "card", align: "center" }).html).toContain("gb-fms-card");
    const qu = out("quote", { style: "bar", size: "large", photo: "https://x.test/p.jpg" }).html; expect(qu).toContain("gb-pqs-bar"); expect(qu).toContain("gb-pq-ph");
    expect(out("callout", { kind: "warning" }).html).toContain("<svg"); expect(out("image", {}).html).toContain("gb-fig-ph"); expect(out("image", { image: "https://x.test/a.jpg", ratio: "1:1", shadow: true }).html).toMatch(/gb-fir-1x1[^"]*gb-fig-sh|gb-fig-sh[^"]*gb-fir-1x1/);
    expect(out("divider", { style: "ornament" }).html).toContain("gb-div-ornament"); expect(out("social-links", { display: "icons" }).html).toContain('<span class="gb-sr">X</span>'); expect(out("checklist", { marker: "dot" }).html).toContain("gb-ckm-dot"); const ci = out("contact-info", {}).html; expect(ci).toContain("gb-ci-ico"); expect(ci).toMatch(/<div class="gb-ci-cell"><dt>/); // dt and dd are direct children of the cell: valid for a definition list
  });
});

describe("email sign-up call to actions use the Ghost sign-up portal", () => {
  // Every section that used to collect just an email now opens Portal, which asks for name and email and offers to join or subscribe.
  it("no section emits an email-only members form; each opens the portal", () => {
    const types = ["newsletter", "hero-form", "hero-newsletter", "lead-magnet"];
    for (const t of types) {
      const h = out(t, {}).html;
      expect(h, t).toContain('data-portal="signup"'); expect(h, t).not.toContain("data-members-form"); expect(h, t).not.toContain('type="email"');
    }
  });
});

describe("settings that no longer do anything are not offered in the editor", () => {
  it("the old email placeholder, success text and form label are hidden for sign-up sections", async () => {
    const { getDef } = await import("../src/registry.ts"); const { describeFields } = await import("../src/introspect.ts");
    for (const t of ["newsletter", "hero-form", "hero-newsletter", "lead-magnet"]) {
      const keys = describeFields(getDef(t).schema).map((f) => f.key);
      for (const k of ["placeholder", "success", "label"]) expect(keys, `${t}.${k}`).not.toContain(k);
      expect(keys).toContain("buttonLabel");
    }
  });
});

describe("full-height heroes fill the screen below the header", () => {
  it("the theme script publishes the header height and the heroes size themselves from it", () => {
    let t = createTheme("T", "t"); t = applyCommand(t, { op: "addSection", page: "home", type: "hero-image", settings: {} });
    const f = buildTheme(t).files; const css = f.get("assets/css/screen.css") as string; const js = f.get("assets/js/main.js") as string;
    expect(js).toContain("--gb-hh"); expect(css).toContain("--gb-fullh:calc(100svh - var(--gb-hh,68px))");
    expect(css).toMatch(/\.gb-hi\{[^}]*min-height:max\(28rem,var\(--gb-fullh\)\)/);
    expect(css).toContain(".gb-s-hero-image.gb-minh-full .gb-hi{");
    let h = createTheme("T", "t"); h = applyCommand(h, { op: "addSection", page: "home", type: "hero", settings: { height: "full" } });
    expect(buildTheme(h).files.get("assets/css/screen.css") as string).toMatch(/\.gb-ht-full\{[^}]*var\(--gb-fullh\) - \(var\(--gb-pt,1\)/);
  });
});

describe("cards are solid on coloured and picture backgrounds", () => {
  it("the surface colour used by cards is opaque inside brand, gradient, image and video sections", () => {
    const css = buildTheme(createTheme("T", "t")).files.get("assets/css/screen.css") as string;
    const rule = css.match(/\.gb-bg-brand,\.gb-bg-gradient[^{]*\{([^}]*)\}/)![1];
    const surface = rule.match(/--gb-surface:([^;]*);/)![1];
    expect(surface).not.toContain("transparent");
  });
});

describe("related posts honour the configured number", () => {
  const post = (settings: object) => { let t = createTheme("T", "t"); t = applyCommand(t, { op: "addSection", page: "post", type: "related-posts", settings } as any); const f = buildTheme(t).files; return { hbs: f.get("post.hbs") as string, css: f.get("assets/css/screen.css") as string }; };
  it("tops a short tag match up with the latest other posts and caps the grid at the configured number", () => {
    for (const limit of [2, 4, 6]) {
      const { hbs, css } = post({ limit, relatedBy: "tag" });
      expect(hbs).toContain(`gb-pc-cap-${limit}`); expect(css).toContain(`.gb-pc-cap-${limit}>:nth-child(n+${limit + 1}){display:none}`);
      expect(hbs).toContain('filter="primary_tag:{{primary_tag.slug}}+id:-{{id}}"'); // the post's own tag first
      expect(hbs).toContain('filter="primary_tag:-{{primary_tag.slug}}+id:-{{id}}"'); // then the latest from other tags, so nothing repeats
      expect(hbs).toContain(`limit="${limit}"`);
    }
    expect(post({ limit: 5, relatedBy: "author" }).hbs).toContain('filter="primary_author:-{{primary_author.slug}}+id:-{{id}}"');
    expect(post({ limit: 5, relatedBy: "any" }).hbs).not.toContain("gb-pc-cap-");
  });
});

describe("section background: publication cover image", () => {
  const cover = (settings: object = {}) => { let t = createTheme("T", "t"); t = applyCommand(t, { op: "addSection", page: "home", type: "features", settings: { background: "cover", ...settings } } as any); return buildTheme(t).files.get("home.hbs") as string; };
  it("uses the Ghost cover image behind the section, and is a plain section when the site has none", () => {
    const h = cover({ bgOverlay: 50 });
    expect(h).toContain('<img class="gb-bgm-img" src="{{@site.cover_image}}"'); expect(h).toContain("{{#if @site.cover_image}}"); expect(h).toContain("gb-bg-{{#if @site.cover_image}}image{{else}}none{{/if}}");
    expect(h).toContain("--gb-ov:0.5"); expect(h).toContain("{{#if @site.cover_image}} gb-has-bgm{{/if}}");
  });
  it("shows in the editor preview with the sample cover and reads as a picture background", () => {
    const o = out("features", { background: "cover" }).html; expect(o).toContain("gb-bg-image"); expect(o).toContain("gb-bgm-img"); expect(o).not.toContain("{{");
  });
});

describe("event list options", () => {
  const ev = (settings: object) => out("event-list", settings).html;
  it("renders every layout, date style and grouping", () => {
    expect(ev({ layout: "cards", columns: 3 })).toMatch(/gb-evl gb-evl-cards[^"]* gb-evc-3/);
    expect(ev({ layout: "timeline" })).toContain("gb-evi-dot");
    expect(ev({ layout: "table" })).toContain("gb-evt-d"); expect(ev({ layout: "table" })).not.toContain("gb-tile");
    expect(ev({ dateStyle: "plain" })).toContain("gb-evi-when"); expect(ev({ dateStyle: "plain" })).not.toContain("gb-tile");
    expect(ev({ dateStyle: "none" })).not.toMatch(/gb-tile|gb-evi-when/);
    const m = ev({ groupBy: "month" }); expect(m).toContain("data-gb-mh"); expect((m.match(/data-gb-mh/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(ev({ groupBy: "none" })).not.toContain("data-gb-mh");
  });
  it("hides the parts you switch off and offers buttons, relative dates and a cap", () => {
    const h = ev({ showPlace: false, showTag: false, showTime: false }); expect(h).not.toContain("Town Hall"); expect(h).not.toContain("gb-badge"); expect(h).not.toContain("7:00 pm");
    const b = ev({ linkStyle: "button", buttonLabel: "See more", items: [{ date: "2099-01-01", time: "", title: "A", place: "", url: "/x/", tag: "" }] }); expect(b).toContain("See more"); expect(b).toContain('href="/x/"'); expect(b).not.toContain('<a href="/x/">A</a>');
    const r = ev({ showRelative: true, maxShown: 2 }); expect(r).toContain("data-gb-rel"); expect(r).toContain('data-gb-max="2"'); expect(r).toContain("data-t-today");
    expect(ev({ hidePast: false, showRelative: true, maxShown: 2 })).not.toContain("data-gb-rel");
    expect(ev({ highlightNext: true })).toContain("gb-ev-hl");
  });
});

describe("tags grid columns", () => {
  it("uses exactly the number of columns chosen (2, 3 or 4), stepping down on smaller screens", () => {
    let t = createTheme("T", "t"); t = applyCommand(t, { op: "addSection", page: "home", type: "tags", settings: { layout: "grid", columns: 4 } } as any);
    const css = buildTheme(t).files.get("assets/css/screen.css") as string;
    expect(css).toContain(".gb-tgc-2{grid-template-columns:repeat(2,minmax(0,1fr))}"); expect(css).toContain(".gb-tgc-3{grid-template-columns:repeat(3,minmax(0,1fr))}"); expect(css).toContain(".gb-tgc-4{grid-template-columns:repeat(4,minmax(0,1fr))}");
    expect(css).not.toMatch(/\.gb-tgc-[234]\{grid-template-columns:repeat\(auto-fill/);
    expect(css).not.toContain("@media(max-width:960px){.gb-tgc-3");
    // columns collapse by the section's own width (a container query), not the window's: a narrow editor preview must still honour 3 and 4
    expect(css).toContain(".gb-s-tags .gb-inner{container-type:inline-size}"); expect(css).toContain("@container(max-width:879px){.gb-tgc-4{grid-template-columns:repeat(3,minmax(0,1fr))}}"); expect(css).toContain("@container(max-width:639px){.gb-tgc-3,.gb-tgc-4{grid-template-columns:repeat(2,minmax(0,1fr))}}");
  });
});

describe("sign-up button alignment", () => {
  const home = (type: string, settings: any = {}) => { let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); const f = buildTheme(t, { preview: true }).files; return { tpl: String(f.get("home.hbs")), css: String(f.get("assets/css/screen.css")) }; };
  it("the Portal sign-up wrapper is a block, so the button follows the section's text-align (centred stays centred, start stays at the start)", () => {
    for (const type of ["newsletter", "hero-newsletter", "hero-form"]) { const { tpl, css } = home(type); expect(tpl, type).toContain("gb-form gb-form-portal"); expect(css, type).toContain(".gb-form-portal{display:block}"); }
    expect(home("newsletter", { layout: "split" }).css).toContain(".gb-ctl-split .gb-nl-action .gb-form{margin-inline:0;text-align:start}");
  });
  it("wrapped rows in centred sections are centred line by line", () => {
    expect(home("hero-proof", { align: "center" }).css).toContain(".gb-hpr.gb-align-center .gb-hpr-text{justify-content:center}");
    let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "addSection", page: "post", type: "post-byline", settings: {} } as any);
    expect(String(buildTheme(t, { preview: true }).files.get("assets/css/screen.css"))).toContain(".gb-bl.gb-align-center .gb-bl-facts{justify-content:center}");
  });
});

describe("sticky footer", () => {
  it("makes the page a column that fills the screen, with the main area taking the spare room", () => {
    const css = buildTheme(createTheme("T", "t")).files.get("assets/css/screen.css") as string;
    expect(css).toMatch(/body\{[^}]*display:flex[^}]*flex-direction:column[^}]*min-height:100(d|s)?vh/); expect(css).toMatch(/\.gb-main\{[^}]*flex:1 0 auto/);
  });
});
