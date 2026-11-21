import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, SecHead, FeaturedOnly, TagFilter, AuthorFilter, responsiveSrc, alignOf } from "./kit.ts";
import { get } from "./blogextras.ts";

// Home-page sections with a point of view: kinetic type, light that follows the cursor, stacked cards, a bookshelf of covers. All motion switches off for visitors who ask for less.
const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
const btns = (s: any, ctx: any) => [s.primaryLabel && button({ label: s.primaryLabel, url: s.primaryUrl, icon: s.primaryIcon, pos: s.primaryIconPos, extra: 'data-portal="signup"' }), s.secondaryLabel && button({ label: s.secondaryLabel, url: s.secondaryUrl, ghost: true })].filter(Boolean).join("");
const BTN = { primaryLabel: z.string().default("Subscribe free"), primaryUrl: z.string().default("#/portal/signup"), primaryIcon: IconField, primaryIconPos: IconPosField, secondaryLabel: z.string().default(""), secondaryUrl: z.string().default("") };
/** Words wrapped in *stars* become highlighted. */
const marks = (t: string) => esc(t).replace(/\*([^*]+)\*/g, '<mark class="gb-stm-mark">$1</mark>');

// ---- Hero with a scrolling band of words ----
const MarqueeSchema = Common.extend({
  eyebrow: z.string().max(60).default(""), title: z.string().default("Words worth your time"), titleLevel: lvl.default(1), subtitle: z.string().default("Essays, interviews and field notes, every week."), ...BTN,
  band: z.string().max(600).default("Essays\nInterviews\nField notes\nShort stories\nLinks worth keeping").describe("One phrase per line. They scroll sideways in a loop."),
  bandStyle: z.enum(["plain", "invert"]).default("invert").describe("plain: outlined band. invert: a solid band with light letters."), speed: z.enum(["slow", "normal", "fast"]).default("normal"), reverse: z.boolean().default(false).describe("Scroll the other way."),
});
export const heroMarquee: SectionDef<typeof MarqueeSchema> = {
  type: "hero-marquee", label: "Hero · giant type with scrolling band", category: "Hero", pages: ["home", "posts", "page"], schema: MarqueeSchema,
  render(s, ctx, id) {
    const group = (dup: boolean) => `<ul class="gb-hmq-group"${dup ? ' aria-hidden="true"' : ""}>${lines(s.band).map((w) => `<li>${esc(w)}</li>`).join("")}</ul>`;
    return wrap("hero-marquee", s, ctx, `<div class="gb-hmq">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hmq-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}<div class="gb-btn-row">${btns(s, ctx)}</div></div>${s.band.trim() ? `<div class="gb-hmq-band gb-hmqs-${s.bandStyle} gb-hmqv-${s.speed}${s.reverse ? " gb-hmq-rev" : ""}" role="presentation"><div class="gb-hmq-track">${group(false)}${group(true)}</div></div>` : ""}`, id);
  },
  css: `.gb-hmq{padding-block:1rem 0}.gb-hmq-title{margin:.3rem 0 1rem;font-family:var(--gb-font-h);font-size:clamp(2.8rem,10vw,8rem);line-height:.95;letter-spacing:-.035em;font-weight:900;text-wrap:balance}.gb-hmq .gb-lead{max-width:38rem;margin-inline:0;text-align:start}.gb-hmq .gb-btn-row{margin-top:1.5rem}
.gb-hmq-band{overflow:hidden;margin-top:3rem;border-block:2px solid var(--gb-text);--gb-hmq-t:30s}.gb-hmqv-normal{--gb-hmq-t:30s}.gb-hmqv-slow{--gb-hmq-t:55s}.gb-hmqv-fast{--gb-hmq-t:16s}.gb-hmq-track{display:flex;width:max-content;animation:gb-hmq var(--gb-hmq-t) linear infinite}.gb-hmq-rev .gb-hmq-track{animation-direction:reverse}
.gb-hmq-group{display:flex;flex:none;align-items:center;list-style:none;margin:0;padding:.7rem 0}.gb-hmq-group li{display:inline-flex;align-items:center;font-family:var(--gb-font-h);font-size:clamp(1.4rem,3.4vw,2.6rem);font-weight:800;text-transform:uppercase;letter-spacing:.02em;white-space:nowrap}.gb-hmq-group li::after{content:"✦";margin-inline:1.5rem;font-size:.7em;opacity:.8}
.gb-hmqs-invert{background:var(--gb-text);color:var(--gb-bg)}.gb-hmqs-plain{background:transparent;color:var(--gb-text)}@keyframes gb-hmq{to{transform:translateX(-50%)}}
@media(prefers-reduced-motion:reduce){.gb-hmq-track{animation:none;width:auto;flex-wrap:wrap}.gb-hmq-group[aria-hidden]{display:none}}`,
};

// ---- Dark hero lit by the cursor ----
const SpotlightSchema = Common.extend({
  eyebrow: z.string().max(60).default(""), title: z.string().default("Ideas, lit from within"), titleLevel: lvl.default(1), subtitle: z.string().default("Move your mouse. A publication for people who like to look closer."), ...BTN,
  glow: z.enum(["brand", "white", "warm"]).default("brand").describe("The colour of the light that follows the cursor."), grid: z.boolean().default(true).describe("A fine grid that only shows where the light falls."),
  height: z.enum(["medium", "large", "full"]).default("large"), align: z.enum(["theme", "center", "start"]).default("theme"),
});
export const heroSpotlight: SectionDef<typeof SpotlightSchema> = {
  type: "hero-spotlight", label: "Hero · cursor spotlight", category: "Hero", pages: ["home", "posts", "page"], schema: SpotlightSchema,
  render(s, ctx, id) {
    return wrap("hero-spotlight", s, ctx, `<div class="gb-hsp gb-hspg-${s.glow} gb-hsph-${s.height} gb-align-${alignOf(s.align, ctx)}${s.grid ? " gb-hsp-grid" : ""}" data-gb-spot><div class="gb-hsp-in">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}<div class="gb-btn-row">${btns(s, ctx)}</div></div></div>`, id);
  },
  css: `.gb-hsp{position:relative;overflow:hidden;display:grid;align-items:center;border-radius:calc(var(--gb-radius)*2);background:#0b0b12;--gb-text:#f8fafc;--gb-muted:#cbd5e1;--gb-link:#fff;--gb-line:rgba(255,255,255,.22);--gb-bg:#0b0b12;color:#f8fafc;--gb-glow:color-mix(in srgb,var(--gb-brand) 60%,transparent);--mx:50%;--my:35%}
.gb-hspg-white{--gb-glow:rgba(255,255,255,.28)}.gb-hspg-warm{--gb-glow:rgba(251,146,60,.4)}.gb-hspg-brand{--gb-glowtone:brand}.gb-hsph-medium{min-height:22rem}.gb-hsph-large{min-height:32rem}.gb-hsph-full{min-height:calc(100vh - var(--gb-hh,68px) - (var(--gb-pt,1) + var(--gb-pb,1))*var(--gb-space));min-height:calc(var(--gb-fullh) - (var(--gb-pt,1) + var(--gb-pb,1))*var(--gb-space))}
.gb-hsp::before{content:"";position:absolute;inset:0;background:radial-gradient(circle 420px at var(--mx) var(--my),var(--gb-glow),transparent 70%);pointer-events:none}.gb-hsp-grid::after{content:"";position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(rgba(255,255,255,.18) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.18) 1px,transparent 1px);background-size:40px 40px;-webkit-mask-image:radial-gradient(circle 300px at var(--mx) var(--my),#000,transparent);mask-image:radial-gradient(circle 300px at var(--mx) var(--my),#000,transparent)}
.gb-hsp-in{position:relative;z-index:1;padding:3rem 2rem;max-width:52rem;margin-inline:auto;width:100%}.gb-hsp.gb-align-center{text-align:center}.gb-hsp.gb-align-center .gb-lead{margin-inline:auto}.gb-hsp.gb-align-center .gb-btn-row{justify-content:center}.gb-hsp .gb-lead{max-width:36rem}.gb-hsp .gb-btn-row{margin-top:1.5rem}`,
};

// ---- Hero with a fanned stack of cards ----
const StackSchema = Common.extend({
  eyebrow: z.string().max(60).default(""), title: z.string().default("A pile of good reading"), titleLevel: lvl.default(1), subtitle: z.string().default("Browse the stack. Every card is a story worth opening."), ...BTN,
  cards: z.array(z.object({ image: z.string().default(""), caption: z.string().max(60).default(""), url: z.string().default("") })).min(2).max(4).default([{ image: "", caption: "The slow web", url: "" }, { image: "", caption: "Notes on reading time", url: "" }, { image: "", caption: "A guide to calm email", url: "" }]),
});
export const heroStack: SectionDef<typeof StackSchema> = {
  type: "hero-stack", label: "Hero · fanned card stack", category: "Hero", pages: ["home", "posts", "page"], schema: StackSchema,
  render(s, ctx, id) {
    const card = (c: (typeof s.cards)[number]) => { const d = ctx.dims(c.image); const im = c.image ? `<img src="${ctx.img(c.image)}" alt="" width="${d?.w ?? 600}" height="${d?.h ?? 750}" loading="lazy" decoding="async">` : ""; const inner = `${im}${c.caption ? `<span class="gb-hst-cap">${esc(c.caption)}</span>` : ""}`; return `<li class="gb-hst-card">${c.url ? `<a class="gb-hst-a" href="${esc(url(c.url))}">${inner}</a>` : `<span class="gb-hst-a">${inner}</span>`}</li>`; };
    return wrap("hero-stack", s, ctx, `<div class="gb-hst"><div class="gb-hst-copy">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}<div class="gb-btn-row">${btns(s, ctx)}</div></div><ul class="gb-hst-stack">${s.cards.map(card).join("")}</ul></div>`, id);
  },
  css: `.gb-hst{display:grid;grid-template-columns:1.1fr 1fr;gap:3rem;align-items:center;padding-block:1rem}.gb-hst-copy{min-width:0}.gb-hst .gb-btn-row{margin-top:1.5rem}
.gb-hst-stack{position:relative;list-style:none;margin:0;padding:0;height:26rem}.gb-hst-card{position:absolute;inset-block-start:0;inset-inline-start:calc(var(--i,0)*13%);width:58%;aspect-ratio:4/5;transform:rotate(var(--r,0deg));transform-origin:50% 90%;transition:transform .35s cubic-bezier(.2,.8,.2,1);z-index:var(--z,1)}
.gb-hst-card:nth-child(1){--i:0;--r:-7deg;--z:1}.gb-hst-card:nth-child(2){--i:1;--r:2deg;--z:2}.gb-hst-card:nth-child(3){--i:2;--r:9deg;--z:3}.gb-hst-card:nth-child(4){--i:3;--r:14deg;--z:4}.gb-hst-stack:hover .gb-hst-card:nth-child(1){transform:rotate(-12deg)}.gb-hst-stack:hover .gb-hst-card:nth-child(2){transform:rotate(1deg) translateY(-6px)}.gb-hst-stack:hover .gb-hst-card:nth-child(3){transform:rotate(14deg)}
.gb-hst-a{position:relative;display:block;width:100%;height:100%;overflow:hidden;border-radius:calc(var(--gb-radius)*1.4);background:color-mix(in srgb,var(--gb-brand) 22%,var(--gb-surface));border:4px solid var(--gb-bg);box-shadow:0 14px 34px rgba(0,0,0,.22);text-decoration:none}.gb-hst-card:nth-child(2) .gb-hst-a{background:color-mix(in srgb,var(--gb-brand) 40%,var(--gb-surface))}.gb-hst-card:nth-child(3) .gb-hst-a{background:color-mix(in srgb,var(--gb-brand) 60%,var(--gb-surface))}.gb-hst-a img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.gb-hst-cap{position:absolute;inset-inline:.6rem;inset-block-end:.6rem;padding:.5rem .7rem;border-radius:calc(var(--gb-radius)/1.5);background:var(--gb-bg);color:var(--gb-text);font-weight:700;font-size:.95rem}@media(max-width:800px){.gb-hst{grid-template-columns:1fr;gap:2rem}.gb-hst-stack{height:22rem;max-width:26rem}}@media(prefers-reduced-motion:reduce){.gb-hst-card{transition:none}}`,
};

// ---- Big statement ----
const StatementSchema = Common.extend({
  eyebrow: z.string().max(60).default(""), text: z.string().max(500).default("We believe good writing should be *slow*, *kind* and free of noise. Everything here is made by people, for people."), size: z.enum(["large", "xl"]).default("large"),
  highlight: z.enum(["marker", "underline", "brand"]).default("marker").describe("How *starred* words stand out."), align: z.enum(["theme", "start", "center"]).default("theme"),
  linkLabel: z.string().default(""), linkUrl: z.string().default(""), by: z.string().max(80).default("").describe("A name or line under the statement."),
});
export const statement: SectionDef<typeof StatementSchema> = {
  type: "statement", label: "Big statement", category: "Content", pages: ["*"], schema: StatementSchema,
  render(s, ctx, id) {
    return wrap("statement", s, ctx, `<div class="gb-stm gb-stms-${s.size} gb-stmh-${s.highlight} gb-align-${alignOf(s.align, ctx)}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<p class="gb-stm-text">${marks(s.text)}</p>${s.by ? `<p class="gb-stm-by gb-muted">${esc(s.by)}</p>` : ""}${s.linkLabel ? `<p>${button({ label: s.linkLabel, url: s.linkUrl, ghost: true })}</p>` : ""}</div>`, id);
  },
  css: `.gb-stm{max-width:62rem;margin-inline:auto}.gb-stm.gb-align-center{text-align:center}.gb-stm-text{margin:.4rem 0;font-family:var(--gb-font-h);font-weight:800;letter-spacing:-.02em;text-wrap:balance}.gb-stms-large .gb-stm-text{font-size:clamp(1.8rem,4.4vw,3.2rem);line-height:1.15}.gb-stms-xl .gb-stm-text{font-size:clamp(2.2rem,6.4vw,5rem);line-height:1.05}
.gb-stm-mark{background:transparent;color:inherit;padding-inline:.1em}.gb-stmh-marker .gb-stm-mark{background:linear-gradient(transparent 55%,color-mix(in srgb,var(--gb-brand) 40%,transparent) 55%)}.gb-stmh-underline .gb-stm-mark{text-decoration:underline;text-decoration-thickness:.09em;text-underline-offset:.12em;text-decoration-color:var(--gb-brand)}.gb-stmh-brand .gb-stm-mark{color:var(--gb-link)}.gb-stm-by{margin:.8rem 0 0}`,
};

// ---- Sticky story ----
const StorySchema = Common.extend({
  eyebrow: z.string().max(60).default(""), title: z.string().default("How it works"), titleLevel: lvl.default(2), text: z.string().default("A pinned heading on one side, a story that scrolls past on the other."), buttonLabel: z.string().default(""), buttonUrl: z.string().default(""),
  panels: z.array(z.object({ title: z.string().max(80), text: z.string().max(400).default(""), image: z.string().default("") })).min(2).max(6).default([{ title: "Pick what you care about", text: "Choose the topics you want to follow.", image: "" }, { title: "We do the gathering", text: "Every week, the best new posts land in one place.", image: "" }, { title: "Read when you like", text: "No streaks, no pressure. Everything stays in your archive.", image: "" }]),
});
export const stickyStory: SectionDef<typeof StorySchema> = {
  type: "sticky-story", label: "Sticky story", category: "Features", pages: ["*"], schema: StorySchema,
  render(s, ctx, id) {
    const p = s.panels.map((x, n) => { const d = ctx.dims(x.image); return `<li class="gb-sst-panel"><span class="gb-sst-n" aria-hidden="true">${String(n + 1).padStart(2, "0")}</span><h3 class="gb-sst-title">${esc(x.title)}</h3>${x.text ? `<p>${esc(x.text)}</p>` : ""}${x.image ? `<img src="${ctx.img(x.image)}" alt="" width="${d?.w ?? 800}" height="${d?.h ?? 500}" loading="lazy" decoding="async">` : ""}</li>`; }).join("");
    return wrap("sticky-story", s, ctx, `<div class="gb-sst"><div class="gb-sst-side">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-sst-h"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-muted"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${s.buttonLabel ? `<p>${button({ label: s.buttonLabel, url: s.buttonUrl })}</p>` : ""}</div><ol class="gb-sst-list">${p}</ol></div>`, id);
  },
  css: `.gb-sst{display:grid;grid-template-columns:1fr 1.4fr;gap:3rem;align-items:start}.gb-sst-side{position:sticky;inset-block-start:calc(var(--gb-hdr,0px) + 1.25rem)}.gb-sst-h{margin:0 0 .6rem;font-size:clamp(2rem,4.5vw,3.2rem);line-height:1.08;letter-spacing:-.02em}.gb-sst-list{list-style:none;margin:0;padding:0;display:grid;gap:1.5rem}
.gb-sst-panel{min-height:16rem;padding:2rem;border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-surface);box-shadow:var(--gb-shadow)}.gb-sst-n{display:block;font-family:var(--gb-font-h);font-size:3.2rem;font-weight:900;line-height:1;color:var(--gb-link)}.gb-sst-title{margin:.6rem 0 .4rem;font-size:1.5rem}.gb-sst-panel p{margin:.2rem 0;color:var(--gb-muted)}.gb-sst-panel img{display:block;width:100%;height:auto;margin-top:1rem;border-radius:var(--gb-radius)}
@media(max-width:800px){.gb-sst{grid-template-columns:1fr;gap:1.5rem}.gb-sst-side{position:static}.gb-sst-panel{min-height:0}}`,
};

// ---- Numbers that count up ----
const CountSchema = Common.extend({
  ...SecHead, title: z.string().default(""), titleLevel: lvl.default(2),
  items: z.array(z.object({ value: z.number().min(0).max(1_000_000_000), decimals: z.number().int().min(0).max(2).default(0), prefix: z.string().max(4).default(""), suffix: z.string().max(6).default(""), label: z.string().max(60) })).min(1).max(6).default([{ value: 12400, decimals: 0, prefix: "", suffix: "", label: "Readers every week" }, { value: 320, decimals: 0, prefix: "", suffix: "+", label: "Essays published" }, { value: 98, decimals: 0, prefix: "", suffix: "%", label: "Would recommend us" }]),
});
const fmtNum = (v: number, dec: number) => v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
export const countUp: SectionDef<typeof CountSchema> = {
  type: "count-up", label: "Numbers that count up", category: "Features", pages: ["*"], schema: CountSchema,
  render(s, ctx, id) {
    const it = s.items.map((i) => `<li class="gb-cup-item"><p class="gb-cup-num">${esc(i.prefix)}<span data-gb-countup="${i.value}" data-dec="${i.decimals}">${esc(fmtNum(i.value, i.decimals))}</span>${esc(i.suffix)}</p><p class="gb-cup-label">${esc(i.label)}</p></li>`).join("");
    return wrap("count-up", s, ctx, `${head(s, ctx)}<ul class="gb-cup">${it}</ul>`, id);
  },
  css: `.gb-cup{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:2rem}.gb-cup-item{padding-top:1rem;border-block-start:4px solid var(--gb-brand)}.gb-cup-num{margin:0;font-family:var(--gb-font-h);font-size:clamp(2.6rem,7vw,5rem);font-weight:900;line-height:1;letter-spacing:-.03em;font-variant-numeric:tabular-nums}.gb-cup-label{margin:.5rem 0 0;color:var(--gb-muted);font-weight:600}`,
};

// ---- Polaroid wall ----
const PolaroidSchema = Common.extend({
  ...SecHead, title: z.string().default("Moments"), titleLevel: lvl.default(2), tape: z.boolean().default(true).describe("A strip of tape on each photo."),
  items: z.array(z.object({ image: z.string().default(""), caption: z.string().max(80).default("") })).max(12).default([]),
});
export const polaroidWall: SectionDef<typeof PolaroidSchema> = {
  type: "polaroid-wall", label: "Polaroid wall", category: "Media", pages: ["*"], schema: PolaroidSchema,
  render(s, ctx, id) {
    const list = s.items.filter((i) => ctx.img(i.image));
    const fig = (i: (typeof list)[number]) => { const d = ctx.dims(i.image); return `<li class="gb-pol-item"><figure class="gb-pol-fig"><img src="${ctx.img(i.image)}" alt="${esc(i.caption)}" width="${d?.w ?? 600}" height="${d?.h ?? 600}" loading="lazy" decoding="async"><figcaption class="gb-pol-cap">${esc(i.caption)}</figcaption></figure></li>`; };
    const ph = ctx.preview && list.length === 0 ? ["Add a few photos", "in the settings panel", "and they land here"].map((c) => `<li class="gb-pol-item"><figure class="gb-pol-fig"><span class="gb-pol-ph" aria-hidden="true"></span><figcaption class="gb-pol-cap">${esc(c)}</figcaption></figure></li>`).join("") : "";
    return wrap("polaroid-wall", s, ctx, `${head(s, ctx)}<ul class="gb-pol${s.tape ? " gb-pol-tape" : ""}">${list.map(fig).join("") || ph}</ul>`, id);
  },
  css: `.gb-pol{list-style:none;margin:0;padding:1rem 0;display:flex;flex-wrap:wrap;justify-content:center;gap:2rem 1.5rem}.gb-pol-item{width:min(15rem,42%);transform:rotate(var(--r,0deg));transition:transform .25s}.gb-pol-item:nth-child(6n+1){--r:-4deg}.gb-pol-item:nth-child(6n+2){--r:3deg;margin-top:1.2rem}.gb-pol-item:nth-child(6n+3){--r:-2deg}.gb-pol-item:nth-child(6n+4){--r:5deg;margin-top:.8rem}.gb-pol-item:nth-child(6n+5){--r:-5deg}.gb-pol-item:nth-child(6n){--r:2deg;margin-top:1rem}.gb-pol-item:hover{transform:rotate(0) scale(1.05);z-index:2}
.gb-pol-fig{position:relative;margin:0;padding:.6rem;padding-block-end:0;background:#fff;color:#1f2937;box-shadow:0 8px 22px rgba(0,0,0,.25)}.gb-pol-fig img,.gb-pol-ph{display:block;width:100%;aspect-ratio:1;object-fit:cover}.gb-pol-ph{background:linear-gradient(135deg,#e5e7eb,#cbd5e1)}.gb-pol-cap{padding:.7rem .3rem .9rem;text-align:center;font-family:"Segoe Print","Bradley Hand","Comic Sans MS",cursive;font-size:.95rem;min-height:2.6rem}
.gb-pol-tape .gb-pol-fig::before{content:"";position:absolute;inset-block-start:-.7rem;inset-inline-start:calc(50% - 2rem);width:4rem;height:1.3rem;background:rgba(250,204,21,.65);transform:rotate(-3deg)}@media(prefers-reduced-motion:reduce){.gb-pol-item{transition:none}}`,
};

// ---- Magazine shelf ----
const ShelfSchema = Common.extend({
  ...SecHead, title: z.string().default("On the shelf"), titleLevel: lvl.default(2), limit: z.number().int().min(3).max(8).default(5), featuredOnly: FeaturedOnly, tag: TagFilter, author: AuthorFilter,
  showDate: z.boolean().default(true),
});
export const magazineShelf: SectionDef<typeof ShelfSchema> = {
  type: "magazine-shelf", label: "Magazine shelf", category: "Blog", pages: ["*"], schema: ShelfSchema,
  render(s, ctx, id) {
    const li = `<li class="gb-shf-item"><a class="gb-shf-cover" href="{{url}}">{{#if feature_image}}<img ${responsiveSrc("feature_image", "200px", "m")} alt="" width="300" height="400" loading="lazy" decoding="async">{{/if}}<span class="gb-shf-title">{{title}}</span></a>${s.showDate ? `<time class="gb-shf-date gb-meta" datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time>` : ""}</li>`;
    return wrap("magazine-shelf", s, ctx, `${head(s, ctx)}${get(s.limit, s, `<div class="gb-shf-wrap"><ul class="gb-shf">{{#foreach posts}}${li}{{/foreach}}</ul></div>`)}`, id);
  },
  css: `.gb-shf-wrap{position:relative;padding-block-end:1.1rem}.gb-shf-wrap::after{content:"";position:absolute;inset-inline:-.5rem;inset-block-end:0;height:1.1rem;border-radius:3px;background:linear-gradient(var(--gb-line),color-mix(in srgb,var(--gb-text) 25%,var(--gb-line)));box-shadow:0 8px 14px rgba(0,0,0,.18)}
.gb-shf{list-style:none;margin:0;padding:0 .5rem;display:flex;gap:1.4rem;align-items:flex-end;overflow-x:auto;scroll-snap-type:x proximity;perspective:900px;scrollbar-width:none}.gb-shf::-webkit-scrollbar{display:none}.gb-shf-item{flex:1 0 9.5rem;max-width:13rem;scroll-snap-align:start}
.gb-shf-cover{position:relative;display:block;aspect-ratio:3/4;overflow:hidden;border-radius:2px 8px 8px 2px;background:linear-gradient(160deg,var(--gb-brand),color-mix(in srgb,var(--gb-brand) 40%,#000));box-shadow:-4px 6px 14px rgba(0,0,0,.35),inset 5px 0 8px rgba(0,0,0,.25);transform-origin:0 50%;transition:transform .3s cubic-bezier(.2,.8,.2,1)}.gb-shf-cover:hover,.gb-shf-cover:focus-visible{transform:rotateY(-18deg) translateY(-6px)}
.gb-shf-cover img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.gb-shf-title{position:absolute;inset-inline:0;inset-block-end:0;padding:.7rem .8rem;background:#111;color:#fff;font-weight:800;font-size:.9rem;line-height:1.25;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.gb-shf-date{display:block;margin:.5rem 0 0;font-size:.8rem}@media(prefers-reduced-motion:reduce){.gb-shf-cover{transition:none}}`,
};

// ---- Numbered posts: giant outlined numerals ----
const NumPostsSchema = Common.extend({
  ...SecHead, title: z.string().default("Start here"), titleLevel: lvl.default(2), limit: z.number().int().min(3).max(8).default(5), featuredOnly: FeaturedOnly, tag: TagFilter, author: AuthorFilter,
  showTag: z.boolean().default(true), showImage: z.boolean().default(true).describe("A small picture that slides in beside the title."),
});
export const numberedPosts: SectionDef<typeof NumPostsSchema> = {
  type: "numbered-posts", label: "Numbered posts (giant numerals)", category: "Blog", pages: ["*"], schema: NumPostsSchema,
  render(s, ctx, id) {
    const li = `<li class="gb-npo-row"><a class="gb-npo-link" href="{{url}}"><span class="gb-npo-body">${s.showTag ? `{{#primary_tag}}{{#match visibility "internal"}}{{else}}<span class="gb-npo-tag">{{name}}</span>{{/match}}{{/primary_tag}}` : ""}<span class="gb-npo-title">{{title}}</span></span>${s.showImage ? `{{#if feature_image}}<img class="gb-npo-img" ${responsiveSrc("feature_image", "120px", "s")} alt="" width="120" height="80" loading="lazy" decoding="async">{{/if}}` : ""}</a></li>`;
    return wrap("numbered-posts", s, ctx, `${head(s, ctx)}${get(s.limit, s, `<ol class="gb-npo">{{#foreach posts}}${li}{{/foreach}}</ol>`)}`, id);
  },
  css: `.gb-npo{list-style:none;margin:0 auto;padding:0;max-width:56rem;counter-reset:npo;border-block-start:1px solid var(--gb-line)}.gb-npo-row{counter-increment:npo;border-block-end:1px solid var(--gb-line)}
.gb-npo-link{display:flex;align-items:center;gap:1.5rem;padding:1rem .5rem;text-decoration:none;color:var(--gb-text);transition:background .2s,padding .2s}.gb-npo-link::before{content:counter(npo,decimal-leading-zero);flex:none;min-width:1.9em;font-family:var(--gb-font-h);font-size:clamp(2.6rem,7vw,4.6rem);font-weight:900;line-height:1;color:transparent;-webkit-text-stroke:2px var(--gb-text);transition:color .2s}
.gb-npo-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:.2rem}.gb-npo-tag{font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--gb-muted)}.gb-npo-title{font-family:var(--gb-font-h);font-size:clamp(1.15rem,2.6vw,1.7rem);font-weight:800;line-height:1.2}
.gb-npo-img{flex:none;width:7.5rem;height:5rem;object-fit:cover;border-radius:var(--gb-radius);transition:transform .25s}.gb-npo-link:hover,.gb-npo-link:focus-visible{background:var(--gb-surface);padding-inline-start:1.25rem}.gb-npo-link:hover::before,.gb-npo-link:focus-visible::before{color:var(--gb-brand)}.gb-npo-link:hover .gb-npo-img{transform:rotate(-3deg) scale(1.06)}
@media(max-width:560px){.gb-npo-img{width:4.5rem;height:3.4rem}.gb-npo-link{gap:.9rem}}@media(prefers-reduced-motion:reduce){.gb-npo-link,.gb-npo-img{transition:none}}`,
};

export const HOME_FX_SECTIONS = [heroMarquee, heroSpotlight, heroStack, statement, stickyStory, countUp, polaroidWall, magazineShelf, numberedPosts];
