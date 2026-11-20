import { z } from "zod";
import { Common, HeroCommon, type SectionDef } from "./types.ts";
import { wrap, F, button, iconSvg, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { faqLd, SecHead, head, alignOf } from "./kit.ts";

const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const Align = z.enum(["theme", "left", "center"]).default("theme").describe("Where the text sits. theme: as set in Design → Title alignment.");

const HeroSchema = HeroCommon.extend({
  eyebrow: z.string().default(""),
  eyebrowLevel: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(0),
  title: z.string().default("Build something people want to read"),
  titleLevel: lvl.default(1),
  subtitle: z.string().default("A fast, beautiful publication powered by Ghost."),
  primaryLabel: z.string().default("Get started"), primaryUrl: z.string().default("#/portal/signup"),
  secondaryLabel: z.string().default(""), secondaryUrl: z.string().default(""),
  primaryIcon: IconField, primaryIconPos: IconPosField, secondaryIcon: IconField, secondaryIconPos: IconPosField,
  useSiteImage: z.boolean().default(false).describe("Use the publication cover image from Ghost (Settings → Design → Brand) instead of the picture below. Change it in Ghost and every hero follows."),
  image: z.string().default(""), imageAlt: z.string().default(""),
  align: Align,
  height: z.enum(["small", "medium", "large", "full"]).default("medium"),
  layout: z.enum(["stacked", "background", "image-left", "image-right"]).default("stacked")
    .describe("stacked: image under the text. background: image fills the hero behind the text. image-left / image-right: image beside the text (stacks on phones)."),
  overlay: z.enum(["light", "medium", "strong"]).default("medium").describe("Darkening over a background image so the text stays readable."),
  visual: z.enum(["none", "orbs", "window"]).default("none").describe("A drawn decoration that needs no picture. orbs: soft blurred blobs of your brand colour behind the text. window: an app-window illustration beside the text (when the hero has no picture), for product and software sites."),
});
export const hero: SectionDef<typeof HeroSchema> = {
  type: "hero", label: "Hero", category: "Hero", pages: ["home", "posts", "page"], schema: HeroSchema,
  render(s, ctx, id) {
    const eb = s.eyebrow ? (s.eyebrowLevel ? `<h${s.eyebrowLevel} class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</h${s.eyebrowLevel}>` : `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>`) : "";
    const btns = [s.primaryLabel && button({ label: s.primaryLabel, url: s.primaryUrl, icon: s.primaryIcon, pos: s.primaryIconPos }),
      s.secondaryLabel && button({ label: s.secondaryLabel, url: s.secondaryUrl, ghost: true, icon: s.secondaryIcon, pos: s.secondaryIconPos })].filter(Boolean).join("");
    const dm = ctx.dims(s.image); const bg = s.layout === "background";
    const credit = !s.useSiteImage && s.image && ctx.credit(s.image) ? `<p class="gb-credit">${esc(ctx.credit(s.image))}</p>` : "";
    // A background image is decorative (the text carries the message), so it gets an empty alt; beside the text it keeps its description.
    const site = s.useSiteImage; // the publication cover from Ghost: only drawn when the site has one
    const img = site ? `{{#if @site.cover_image}}<img class="${bg ? "gb-hero-bg" : "gb-hero-img"}" src="{{@site.cover_image}}" alt="${bg ? "" : s.imageAlt ? esc(s.imageAlt) : "{{@site.title}}"}" width="1600" height="900" fetchpriority="high" decoding="async">{{/if}}`
      : s.image ? `<img class="${bg ? "gb-hero-bg" : "gb-hero-img"}" src="${ctx.img(s.image)}" alt="${bg ? "" : esc(s.imageAlt)}" width="${dm?.w ?? 1200}" height="${dm?.h ?? 675}" fetchpriority="high" decoding="async">` : "";
    const copy = `<div class="gb-hero-copy">${eb}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p><div class="gb-btn-row">${btns}</div></div>`;
    const shade = site ? `{{#if @site.cover_image}}<div class="gb-hero-shade"></div>{{/if}}` : `<div class="gb-hero-shade"></div>`;
    const inner = bg && (s.image || site) ? `${img}${shade}${copy}${credit}` : `${copy}${img}${credit}`;
    // No picture, nothing to put behind or beside the text; a site cover that is not set yet falls back the same way.
    const layout = !site && bg && !s.image ? "stacked" : site && s.layout !== "stacked" ? `{{#if @site.cover_image}}${s.layout}{{else}}stacked{{/if}}` : s.layout;
    const win = s.visual === "window" && !s.image && !site;
    const deco = s.visual === "orbs" ? `<span class="gb-hv-orb gb-hv-o1" aria-hidden="true"></span><span class="gb-hv-orb gb-hv-o2" aria-hidden="true"></span>` : "";
    const art = win ? `<div class="gb-hv-win" aria-hidden="true"><div class="gb-hv-bar"><i></i><i></i><i></i></div><div class="gb-hv-body"><div class="gb-hv-tiles"><b></b><b></b><b></b></div><div class="gb-hv-chart"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="gb-hv-lines"><i></i><i></i><i></i></div></div></div>` : "";
    return wrap("hero", s, ctx, `<div class="gb-hero gb-hl-${win ? "visual" : layout}${s.visual === "orbs" ? " gb-hv-has" : ""} gb-ho-${s.overlay} gb-align-${alignOf(s.align, ctx)} gb-ht-${s.height}">${deco}${win ? `${copy}${art}` : inner}</div>`, id);
  },
  css: `.gb-hero{display:flex;flex-direction:column;gap:2rem;justify-content:center}
.gb-ht-small{min-height:240px}.gb-ht-medium{min-height:380px}.gb-ht-large{min-height:560px}.gb-ht-full{min-height:calc(100vh - var(--gb-hh,68px) - (var(--gb-pt,1) + var(--gb-pb,1))*var(--gb-space));min-height:calc(var(--gb-fullh) - (var(--gb-pt,1) + var(--gb-pb,1))*var(--gb-space))}@media(max-width:720px){.gb-ht-full{min-height:calc(var(--gb-fullh) - (var(--gb-ppt,var(--gb-pt,1)) + var(--gb-ppb,var(--gb-pb,1)))*var(--gb-space))}}
.gb-hl-background{position:relative;overflow:hidden;color:#fff;background:#111;border-radius:var(--gb-radius);padding:3rem 1.5rem}.gb-hl-background>.gb-hero-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.gb-hero-shade{position:absolute;inset:0;background:rgba(0,0,0,.45)}.gb-ho-medium{--gb-shade:.45}.gb-ho-light .gb-hero-shade{background:rgba(0,0,0,.25)}.gb-ho-strong .gb-hero-shade{background:rgba(0,0,0,.65)}
.gb-hl-background>.gb-hero-copy,.gb-hl-background>.gb-credit{position:relative}.gb-hl-background .gb-lead,.gb-hl-background .gb-eyebrow,.gb-hl-background .gb-credit{color:#fff}.gb-hl-background .gb-lead{opacity:.92}.gb-hl-background .gb-btn{background:#fff;color:#111;border-color:#fff}.gb-hl-background .gb-btn-ghost{background:transparent;color:#fff}
.gb-hl-image-left,.gb-hl-image-right{display:grid;grid-template-columns:1fr 1fr;gap:2.5rem;align-items:center}.gb-hl-image-left .gb-hero-img,.gb-hl-image-right .gb-hero-img{width:100%;height:100%;min-height:16rem;max-height:34rem;object-fit:cover}.gb-hl-image-left .gb-hero-img{order:-1}
.gb-hl-image-left .gb-hero-copy,.gb-hl-image-right .gb-hero-copy{text-align:start}.gb-hl-image-left .gb-lead,.gb-hl-image-right .gb-lead{margin-inline:0}.gb-hl-image-left .gb-btn-row,.gb-hl-image-right .gb-btn-row{justify-content:flex-start}.gb-hl-image-left .gb-credit,.gb-hl-image-right .gb-credit{grid-column:1/-1}
@media(max-width:720px){.gb-hl-image-left,.gb-hl-image-right{grid-template-columns:1fr;gap:1.5rem}.gb-hl-image-left .gb-hero-img{order:0}.gb-hl-background{padding:2rem 1rem}}
.gb-hv-has{position:relative;isolation:isolate}.gb-hv-orb{position:absolute;z-index:-1;border-radius:50%;filter:blur(64px);opacity:.38;pointer-events:none}.gb-hv-o1{inline-size:20rem;block-size:20rem;inset-block-start:-4rem;inset-inline-start:-2rem;background:var(--gb-brand)}.gb-hv-o2{inline-size:18rem;block-size:18rem;inset-block-end:-3rem;inset-inline-end:0;background:color-mix(in srgb,var(--gb-brand) 55%,#ec4899)}
.gb-hl-visual{display:grid;grid-template-columns:1.05fr 1fr;gap:3rem;align-items:center}.gb-hl-visual .gb-hero-copy{text-align:start}.gb-hl-visual .gb-lead{margin-inline:0}.gb-hl-visual .gb-btn-row{justify-content:flex-start}
.gb-hv-win{background:var(--gb-pg-bg);color:var(--gb-pg-text);border:1px solid var(--gb-pg-line);border-radius:calc(var(--gb-radius)*1.4);box-shadow:0 2rem 4rem rgba(0,0,0,.28);overflow:hidden;transform:perspective(1400px) rotateY(-6deg) rotateX(2deg);transform-origin:left center}.gb-hv-bar{display:flex;gap:.4rem;padding:.7rem .9rem;background:var(--gb-pg-surface);border-block-end:1px solid var(--gb-pg-line)}.gb-hv-bar i{inline-size:.65rem;block-size:.65rem;border-radius:50%;background:var(--gb-pg-line)}.gb-hv-bar i:first-child{background:#f87171}.gb-hv-bar i:nth-child(2){background:#fbbf24}.gb-hv-bar i:nth-child(3){background:#4ade80}
.gb-hv-body{display:grid;gap:1rem;padding:1.1rem}.gb-hv-tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:.75rem}.gb-hv-tiles b{block-size:3.4rem;border-radius:calc(var(--gb-radius)*.6);background:var(--gb-pg-surface);border:1px solid var(--gb-pg-line)}.gb-hv-tiles b:first-child{background:color-mix(in srgb,var(--gb-brand) 16%,var(--gb-pg-bg));border-color:color-mix(in srgb,var(--gb-brand) 40%,transparent)}
.gb-hv-chart{display:flex;align-items:flex-end;gap:.5rem;block-size:8rem;padding:.8rem;border-radius:calc(var(--gb-radius)*.6);background:var(--gb-pg-surface)}.gb-hv-chart i{flex:1;border-radius:.25rem .25rem 0 0;background:color-mix(in srgb,var(--gb-brand) 35%,var(--gb-pg-bg))}.gb-hv-chart i:nth-child(1){block-size:35%}.gb-hv-chart i:nth-child(2){block-size:50%}.gb-hv-chart i:nth-child(3){block-size:42%}.gb-hv-chart i:nth-child(4){block-size:68%}.gb-hv-chart i:nth-child(5){block-size:58%}.gb-hv-chart i:nth-child(6){block-size:80%}.gb-hv-chart i:nth-child(7){block-size:72%}.gb-hv-chart i:nth-child(8){block-size:96%;background:var(--gb-brand)}
.gb-hv-lines{display:grid;gap:.5rem}.gb-hv-lines i{block-size:.6rem;border-radius:99px;background:var(--gb-pg-line)}.gb-hv-lines i:nth-child(2){inline-size:78%}.gb-hv-lines i:nth-child(3){inline-size:52%}
@media(max-width:860px){.gb-hl-visual{grid-template-columns:1fr;gap:2rem}.gb-hv-win{transform:none}}@media(prefers-reduced-motion:reduce){.gb-hv-win{transform:none}}
`,
};

const FeaturesSchema = Common.extend({
  ...SecHead,
  title: z.string().default("Everything you need"), titleLevel: lvl.default(2), align: Align,
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
  phoneColumns: z.union([z.literal(1), z.literal(2)]).default(1),
  layout: z.enum(["cards", "plain", "row"]).default("cards").describe("cards: each feature in a card. plain: no card. row: the icon beside the text."),
  iconStyle: z.enum(["plain", "circle", "square"]).default("circle").describe("The shape behind each icon."),
  items: z.array(z.object({ markIcon: IconField, icon: z.string().max(4).default("").describe("A letter or emoji, used only when no icon is picked."), title: z.string(), text: z.string().default("") })).max(12)
    .default([{ markIcon: "zap", icon: "", title: "Fast", text: "Static, cached, and lean." }, { markIcon: "lock", icon: "", title: "Private", text: "You own your data." }, { markIcon: "mail", icon: "", title: "Newsletter", text: "Email built in." }]),
});
export const features: SectionDef<typeof FeaturesSchema> = {
  type: "features", label: "Feature grid", category: "Features", pages: ["*"], schema: FeaturesSchema,
  render(s, ctx, id) {
    const mark = (i: (typeof s.items)[number]) => { const g = i.markIcon ? iconSvg(i.markIcon) : i.icon ? esc(i.icon) : ""; return g ? `<span class="gb-icon gb-fis-${s.iconStyle}" aria-hidden="true">${g}</span>` : ""; };
    const items = s.items.map((i) => `<li class="${s.layout === "cards" ? "gb-card " : ""}gb-fi">${mark(i)}<div class="gb-fi-body"><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></div></li>`).join("");
    return wrap("features", s, ctx, `${head(s, ctx, (s.align as string) === "left" ? "start" : undefined)}<ul class="gb-grid gb-cols-${s.columns} gb-pcols-${s.phoneColumns} gb-fl-${s.layout}${alignOf(s.align, ctx) === "start" ? " gb-align-start" : ""}">${items}</ul>`, id);
  },
  css: `.gb-fi{display:flex;flex-direction:column;gap:.5rem}.gb-fi h3{margin:.1rem 0 .25rem}.gb-fi p{margin:0;color:var(--gb-muted)}.gb-fi-body{min-width:0}.gb-fl-row .gb-fi{flex-direction:row;align-items:flex-start;gap:1rem}.gb-fl-cards .gb-fi,.gb-fl-plain .gb-fi{align-items:flex-start}.gb-align-center .gb-fl-cards .gb-fi,.gb-fl-plain.gb-align-center .gb-fi{align-items:center}
.gb-fi .gb-icon{display:inline-grid;place-items:center;flex:none;width:2.6rem;height:2.6rem;font-size:1.3rem;color:var(--gb-link)}.gb-fi .gb-icon svg{width:1.4rem;height:1.4rem}.gb-fis-circle{border-radius:50%;background:color-mix(in srgb,var(--gb-brand) 14%,var(--gb-bg))}.gb-fis-square{border-radius:calc(var(--gb-radius)/1.5);background:color-mix(in srgb,var(--gb-brand) 14%,var(--gb-bg))}.gb-fis-plain{width:auto!important;height:auto!important}
@media(max-width:720px){.gb-pcols-2{grid-template-columns:repeat(2,1fr)!important}}`,
};

const PricingSchema = Common.extend({
  ...SecHead,
  title: z.string().default("Pricing"), titleLevel: lvl.default(2),
  plans: z.array(z.object({
    name: z.string(), description: z.string().max(120).default(""), price: z.string().default(""), period: z.string().default("/month"),
    features: z.array(z.string()).default([]), buttonLabel: z.string().default("Choose"), buttonIcon: IconField, buttonIconPos: IconPosField,
    /** Link to a Ghost tier slug: opens Ghost signup for that tier (FR-5.2.3). */
    tierSlug: z.string().regex(/^[a-z0-9-]*$/).default(""), url: z.string().default(""), badge: z.string().default(""),
  })).min(1).max(5).default([
    { name: "Free", price: "$0", period: "", features: ["Public posts"], buttonLabel: "Sign up", tierSlug: "free", url: "", badge: "" },
    { name: "Pro", price: "$8", period: "/month", features: ["All posts", "Comments"], buttonLabel: "Upgrade", tierSlug: "", url: "", badge: "Best choice" },
  ]),
});
export const pricing: SectionDef<typeof PricingSchema> = {
  type: "pricing", label: "Pricing plans", category: "Pricing", pages: ["*"], schema: PricingSchema,
  render(s, ctx, id) {
    const anyHl = s.plans.some((p) => p.badge);
    const plans = s.plans.map((p) => {
      const href = p.tierSlug ? `#/portal/signup/${esc(p.tierSlug)}` : url(p.url);
      const portal = p.tierSlug ? ` data-portal="signup/${esc(p.tierSlug)}"` : "";
      return `<li class="gb-card gb-plan${p.badge ? " gb-plan-hl" : ""}">${p.badge ? `<span class="gb-badge">${esc(p.badge)}</span>` : ""}<h3>${esc(p.name)}</h3>${p.description ? `<p class="gb-plan-desc">${esc(p.description)}</p>` : ""}<p class="gb-price">${esc(p.price)}<small>${esc(p.period)}</small></p><ul class="gb-plan-list">${p.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>${button({ label: p.buttonLabel, url: "", rawHref: href, ghost: anyHl && !p.badge, icon: p.buttonIcon, pos: p.buttonIconPos, extra: portal.trim() })}</li>`;
    }).join("");
    return wrap("pricing", s, ctx, `${head(s, ctx)}<ul class="gb-grid gb-plans" style="grid-template-columns:repeat(${Math.min(s.plans.length, 3)},1fr)">${plans}</ul>`, id);
  },
  css: `.gb-plan{position:relative;display:flex;flex-direction:column;gap:.75rem}.gb-price{font-size:2.2rem;font-weight:700;margin:0;color:var(--gb-text)!important}.gb-price small{font-size:.9rem;color:var(--gb-muted)}
.gb-plan-desc{margin:0;color:var(--gb-muted);font-size:.95rem}.gb-plan-hl{border-color:var(--gb-brand);box-shadow:0 0 0 2px color-mix(in srgb,var(--gb-brand) 35%,transparent)}@media(min-width:900px){.gb-plan-hl{transform:translateY(-.6rem);box-shadow:0 0 0 2px color-mix(in srgb,var(--gb-brand) 40%,transparent),0 1.2rem 2.4rem rgba(0,0,0,.14)}}@media(prefers-reduced-motion:reduce){.gb-plan-hl{transform:none}}.gb-plan-list{list-style:none;padding:0;margin:0 0 1rem;flex:1;display:grid;gap:.4rem}.gb-plan-list li{padding-inline-start:1.5rem;position:relative}.gb-plan-list li::before{content:"✓";position:absolute;inset-inline-start:0;color:var(--gb-ok);font-weight:700}.gb-plan .gb-badge{position:absolute;top:-.7rem;inset-inline-end:1rem}`,
};

const FaqSchema = Common.extend({
  ...SecHead,
  title: z.string().default("Questions, answered"), titleLevel: lvl.default(2),
  style: z.enum(["lines", "boxed"]).default("lines").describe("lines: a divider between questions. boxed: each question in its own box."), columns: z.union([z.literal(1), z.literal(2)]).default(1).describe("Two columns on wide screens."), openFirst: z.boolean().default(false),
  items: z.array(z.object({ q: z.string(), a: z.string() })).max(30).default([{ q: "How do I subscribe?", a: "Click Subscribe and enter your email address. We will send a link to confirm." }, { q: "Is it free?", a: "Yes. A free membership gets you every public post." }, { q: "Can I cancel any time?", a: "Always. One click in your account page." }, { q: "How often do you publish?", a: "Once a week, usually on Friday." }]),
});
export const faq: SectionDef<typeof FaqSchema> = {
  type: "faq", label: "FAQ", category: "Info", pages: ["*"], schema: FaqSchema,
  render(s, ctx, id) {
    const items = s.items.map((i, n) => `<details class="gb-faq-item"${s.openFirst && n === 0 ? " open" : ""}><summary>${esc(i.q)}</summary><p>${esc(i.a)}</p></details>`).join("");
    const ld = ctx.design.seo.faqSchema ? faqLd(s.items) : "";
    return wrap("faq", s, ctx, `${head(s, ctx)}<div class="gb-faq gb-faqs-${s.style} gb-faqc-${s.columns}">${items}</div>${ld}`, id);
  },
  css: `.gb-faq{max-width:48rem;margin-inline:auto}.gb-faqc-2{max-width:none;columns:2;column-gap:2rem}.gb-faqc-2 .gb-faq-item{break-inside:avoid}@media(max-width:720px){.gb-faqc-2{columns:1}}
.gb-faq-item{border-bottom:1px solid var(--gb-line);padding:1rem 0}.gb-faq-item summary{cursor:pointer;font-weight:600;list-style:none;display:flex;justify-content:space-between;gap:1rem;align-items:center}.gb-faq-item summary::-webkit-details-marker{display:none}.gb-faq-item summary::after{content:"+";flex:none;font-size:1.4rem;line-height:1;color:var(--gb-muted);transition:transform .15s}.gb-faq-item[open] summary::after{transform:rotate(45deg)}.gb-faq-item p{color:var(--gb-muted);margin:.75rem 0 0}
.gb-faqs-boxed .gb-faq-item{border:1px solid var(--gb-line);border-radius:var(--gb-radius);padding:1rem 1.25rem;margin-bottom:.75rem;background:var(--gb-surface)}.gb-faqs-lines{--gb-faql:1}.gb-faqc-1{column-count:auto}`,
};

const CtaSchema = Common.extend({
  eyebrow: z.string().max(60).default(""),
  title: z.string().default("Join the newsletter"), titleLevel: lvl.default(2), text: z.string().default("New posts, straight to your inbox."),
  buttonLabel: z.string().default("Subscribe"), buttonUrl: z.string().default("#/portal/signup"), buttonIcon: IconField, buttonIconPos: IconPosField,
  secondaryLabel: z.string().max(40).default(""), secondaryUrl: z.string().default(""),
  layout: z.enum(["center", "split", "panel"]).default("center").describe("center: everything centred. split: the words on the left, the buttons on the right. panel: centred inside a tinted, rounded panel."),
});
export const cta: SectionDef<typeof CtaSchema> = {
  type: "cta", label: "Call to action", category: "Conversion", pages: ["*"], schema: CtaSchema,
  render(s, ctx, id) {
    const btns = `<div class="gb-btn-row">${button({ label: s.buttonLabel, url: s.buttonUrl, icon: s.buttonIcon, pos: s.buttonIconPos, extra: 'data-portal="signup"' })}${s.secondaryLabel ? button({ label: s.secondaryLabel, url: s.secondaryUrl, ghost: true }) : ""}</div>`;
    return wrap("cta", s, ctx, `<div class="gb-cta gb-ctl-${s.layout}"><div class="gb-cta-copy">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel}${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p${F(ctx, "text")}>${esc(s.text)}</p></div>${btns}</div>`, id);
  },
  css: "",
};
