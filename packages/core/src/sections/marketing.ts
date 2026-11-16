import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F } from "./helpers.ts";
import { esc, url } from "../util.ts";

const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const Align = z.enum(["left", "center"]).default("center");

const HeroSchema = Common.extend({
  eyebrow: z.string().default(""),
  eyebrowLevel: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(0),
  title: z.string().default("Build something people want to read"),
  titleLevel: lvl.default(1),
  subtitle: z.string().default("A fast, beautiful publication powered by Ghost."),
  primaryLabel: z.string().default("Get started"), primaryUrl: z.string().default("#/portal/signup"),
  secondaryLabel: z.string().default(""), secondaryUrl: z.string().default(""),
  image: z.string().default(""), imageAlt: z.string().default(""),
  align: Align,
  height: z.enum(["small", "medium", "large", "full"]).default("medium"),
});
export const hero: SectionDef<typeof HeroSchema> = {
  type: "hero", label: "Hero", category: "Hero", pages: ["home", "posts", "page"], schema: HeroSchema,
  render(s, ctx, id) {
    const eb = s.eyebrow ? (s.eyebrowLevel ? `<h${s.eyebrowLevel} class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</h${s.eyebrowLevel}>` : `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>`) : "";
    const btns = [s.primaryLabel && `<a class="gb-btn" href="${url(s.primaryUrl)}">${esc(s.primaryLabel)}</a>`,
      s.secondaryLabel && `<a class="gb-btn gb-btn-ghost" href="${url(s.secondaryUrl)}">${esc(s.secondaryLabel)}</a>`].filter(Boolean).join("");
    const img = s.image ? `<img class="gb-hero-img" src="${ctx.img(s.image)}" alt="${esc(s.imageAlt)}" width="1200" height="675" fetchpriority="high">` : "";
    return wrap("hero", s, ctx, `<div class="gb-hero gb-align-${s.align} gb-ht-${s.height}"><div class="gb-hero-copy">${eb}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p><div class="gb-btn-row">${btns}</div></div>${img}</div>`, id);
  },
  css: `.gb-hero{display:flex;flex-direction:column;gap:2rem;justify-content:center}.gb-align-center{text-align:center;align-items:center}.gb-align-center .gb-btn-row{justify-content:center}
.gb-ht-small{min-height:240px}.gb-ht-medium{min-height:380px}.gb-ht-large{min-height:560px}.gb-ht-full{min-height:calc(100vh - 68px)}
.gb-hero-title{font-size:clamp(2rem,5vw,3.75rem);line-height:1.1;margin:.25rem 0}.gb-lead{font-size:1.2rem;color:var(--gb-muted);max-width:42rem;margin:1rem auto}
.gb-align-left .gb-lead{margin-inline:0}.gb-hero-img{max-width:100%;height:auto;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}
.gb-eyebrow{color:var(--gb-brand);font-weight:600;text-transform:uppercase;letter-spacing:.08em;font-size:.8rem;margin:0}`,
};

const FeaturesSchema = Common.extend({
  title: z.string().default("Everything you need"), titleLevel: lvl.default(2), align: Align,
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
  phoneColumns: z.union([z.literal(1), z.literal(2)]).default(1),
  items: z.array(z.object({ icon: z.string().max(4).default("★"), title: z.string(), text: z.string().default("") })).max(12)
    .default([{ icon: "⚡", title: "Fast", text: "Static, cached, and lean." }, { icon: "🔒", title: "Private", text: "You own your data." }, { icon: "✉", title: "Newsletter", text: "Email built in." }]),
});
export const features: SectionDef<typeof FeaturesSchema> = {
  type: "features", label: "Feature grid", category: "Features", pages: ["*"], schema: FeaturesSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => `<li class="gb-card"><span class="gb-icon" aria-hidden="true">${esc(i.icon)}</span><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></li>`).join("");
    return wrap("features", s, ctx, `<h${s.titleLevel} class="gb-title gb-align-${s.align}"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><ul class="gb-grid gb-cols-${s.columns} gb-pcols-${s.phoneColumns}">${items}</ul>`, id);
  },
  css: `.gb-title{font-size:2rem;margin:0 0 2rem;font-family:var(--gb-font-h)}.gb-title.gb-align-center{text-align:center}
.gb-grid{display:grid;gap:1.25rem;list-style:none;margin:0;padding:0}.gb-cols-2{grid-template-columns:repeat(2,1fr)}.gb-cols-3{grid-template-columns:repeat(3,1fr)}.gb-cols-4{grid-template-columns:repeat(4,1fr)}
.gb-card{background:var(--gb-surface);padding:1.5rem;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}.gb-card h3{margin:.5rem 0}.gb-card p{margin:0;color:var(--gb-muted)}.gb-icon{font-size:1.6rem}
@media(max-width:720px){.gb-grid{grid-template-columns:1fr!important}.gb-pcols-2{grid-template-columns:repeat(2,1fr)!important}}`,
};

const PricingSchema = Common.extend({
  title: z.string().default("Pricing"), titleLevel: lvl.default(2),
  plans: z.array(z.object({
    name: z.string(), price: z.string().default(""), period: z.string().default("/month"),
    features: z.array(z.string()).default([]), buttonLabel: z.string().default("Choose"),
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
    const plans = s.plans.map((p) => {
      const href = p.tierSlug ? `#/portal/signup/${esc(p.tierSlug)}` : url(p.url);
      const portal = p.tierSlug ? ` data-portal="signup/${esc(p.tierSlug)}"` : "";
      return `<li class="gb-card gb-plan">${p.badge ? `<span class="gb-badge">${esc(p.badge)}</span>` : ""}<h3>${esc(p.name)}</h3><p class="gb-price">${esc(p.price)}<small>${esc(p.period)}</small></p><ul class="gb-plan-list">${p.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul><a class="gb-btn" href="${href}"${portal}>${esc(p.buttonLabel)}</a></li>`;
    }).join("");
    return wrap("pricing", s, ctx, `<h${s.titleLevel} class="gb-title gb-align-center"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><ul class="gb-grid gb-plans" style="grid-template-columns:repeat(${Math.min(s.plans.length, 3)},1fr)">${plans}</ul>`, id);
  },
  css: `.gb-plan{position:relative;display:flex;flex-direction:column;gap:.75rem}.gb-price{font-size:2.2rem;font-weight:700;margin:0;color:var(--gb-text)!important}.gb-price small{font-size:.9rem;color:var(--gb-muted)}
.gb-plan-list{list-style:none;padding:0;margin:0 0 1rem;flex:1}.gb-plan-list li{padding:.25rem 0}.gb-badge{position:absolute;top:-.7rem;inset-inline-end:1rem;background:var(--gb-brand);color:var(--gb-on-brand);font-size:.75rem;padding:.2rem .6rem;border-radius:99px}`,
};

const FaqSchema = Common.extend({
  title: z.string().default("Questions, answered"), titleLevel: lvl.default(2),
  items: z.array(z.object({ q: z.string(), a: z.string() })).max(30).default([{ q: "How do I subscribe?", a: "Click Subscribe and enter your email." }]),
});
export const faq: SectionDef<typeof FaqSchema> = {
  type: "faq", label: "FAQ", category: "Content", pages: ["*"], schema: FaqSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => `<details class="gb-faq-item"><summary>${esc(i.q)}</summary><p>${esc(i.a)}</p></details>`).join("");
    const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: s.items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })) }).replace(/</g, "\\u003c").replace(/\{\{/g, "{\\u007b");
    return wrap("faq", s, ctx, `<h${s.titleLevel} class="gb-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${items}<script type="application/ld+json">${ld}</script>`, id);
  },
  css: `.gb-faq-item{border-bottom:1px solid var(--gb-line);padding:1rem 0}.gb-faq-item summary{cursor:pointer;font-weight:600}.gb-faq-item p{color:var(--gb-muted);margin:.75rem 0 0}`,
};

const CtaSchema = Common.extend({
  title: z.string().default("Join the newsletter"), titleLevel: lvl.default(2), text: z.string().default("New posts, straight to your inbox."),
  buttonLabel: z.string().default("Subscribe"), buttonUrl: z.string().default("#/portal/signup"),
});
export const cta: SectionDef<typeof CtaSchema> = {
  type: "cta", label: "Call to action", category: "Conversion", pages: ["*"], schema: CtaSchema,
  render(s, ctx, id) {
    return wrap("cta", s, ctx, `<div class="gb-cta"><h${s.titleLevel}${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p${F(ctx, "text")}>${esc(s.text)}</p><a class="gb-btn" href="${url(s.buttonUrl)}" data-portal="signup">${esc(s.buttonLabel)}</a></div>`, id);
  },
  css: `.gb-cta{text-align:center;padding:3rem 1rem}.gb-cta p{color:var(--gb-muted)}`,
};
