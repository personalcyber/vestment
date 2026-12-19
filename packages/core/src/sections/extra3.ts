import { z } from "zod";
import { Common, HeroCommon, type SectionDef, type RenderCtx } from "./types.ts";
import { iconSvg, wrap, F, button, btnParts, IconField, IconPosField, portalSignup } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, FeaturedOnly, AuthorFilter, postFilter, responsiveSrc, alignOf, HeadAlign, tagShown } from "./kit.ts";

const Align = z.enum(["theme", "start", "center"]).default("theme").describe("Where the text sits. theme: as set in Design → Title alignment.");
type B = { label: string; url: string; icon?: string; pos?: string };
const btns = (a: B, b: B) => [a.label && button(a), b.label && button({ ...b, ghost: true })].filter(Boolean).join("");

// ---- Hero: minimal page title ----
const HeroMinSchema = HeroCommon.extend({ eyebrow: z.string().default(""), title: z.string().default("About us"), titleLevel: lvl.default(1), subtitle: z.string().default("Who we are and what we do."), align: Align });
export const heroMinimal: SectionDef<typeof HeroMinSchema> = {
  type: "hero-minimal", label: "Hero · page title", category: "Hero", pages: ["home", "posts", "page", "tag", "author"], schema: HeroMinSchema,
  render(s, ctx, id) {
    return wrap("hero-minimal", s, ctx, `<div class="gb-hm gb-align-${alignOf(s.align, ctx)}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}</div>`, id);
  },
  css: `.gb-hm{display:flex;flex-direction:column;gap:.25rem}.gb-hm.gb-align-start .gb-lead{margin-inline:0}`,
};

// ---- Hero: full-bleed image ----
const HeroImgSchema = HeroCommon.extend({
  eyebrow: z.string().default(""), title: z.string().default("A place to belong"), titleLevel: lvl.default(1), subtitle: z.string().default("Join a friendly community built around shared interests."),
  image: z.string().default(""), overlay: z.enum(["light", "medium", "strong"]).default("medium"), align: Align,
  primaryLabel: z.string().default("Join us"), primaryUrl: z.string().default("#/portal/signup"), secondaryLabel: z.string().default(""), secondaryUrl: z.string().default(""),
  primaryIcon: IconField, primaryIconPos: IconPosField, secondaryIcon: IconField, secondaryIconPos: IconPosField,
});
export const heroImage: SectionDef<typeof HeroImgSchema> = {
  type: "hero-image", label: "Hero · full-bleed image", category: "Hero", pages: ["home", "posts", "page"], schema: HeroImgSchema,
  render(s, ctx, id) {
    const d = ctx.dims(s.image); const img = s.image ? `<img class="gb-hi-img" src="${ctx.img(s.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} fetchpriority="high" decoding="async">` : "";
    return wrap("hero-image", { ...s, width: "full", background: "none", spaceAbove: 0, spaceBelow: 0 }, ctx, `<div class="gb-hi gb-hi-${s.overlay}">${img}<div class="gb-hi-shade"></div><div class="gb-hi-copy gb-align-${alignOf(s.align, ctx)}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}<div class="gb-btn-row">${btns({ label: s.primaryLabel, url: s.primaryUrl, icon: s.primaryIcon, pos: s.primaryIconPos }, { label: s.secondaryLabel, url: s.secondaryUrl, icon: s.secondaryIcon, pos: s.secondaryIconPos })}</div></div></div>`, id);
  },
  css: `.gb-hi{position:relative;display:grid;min-height:max(28rem,calc(100vh - var(--gb-hh,68px)));min-height:max(28rem,var(--gb-fullh));color:#fff;background:radial-gradient(ellipse at 18% 15%,color-mix(in srgb,#fff 16%,transparent),transparent 55%),radial-gradient(ellipse at 88% 92%,color-mix(in srgb,#000 32%,transparent),transparent 60%),var(--gb-brand);overflow:hidden}.gb-hi-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.gb-hi-shade{position:absolute;inset:0;background:rgba(0,0,0,.4)}.gb-hi-medium{--gb-shade:.4}.gb-hi-light .gb-hi-shade{background:rgba(0,0,0,.25)}.gb-hi-strong .gb-hi-shade{background:rgba(0,0,0,.6)}.gb-hi-copy{position:relative;align-self:center;max-width:var(--gb-page);margin:0 auto;padding:4rem 1.25rem;display:flex;flex-direction:column;gap:.75rem;width:100%}.gb-hi-copy .gb-lead,.gb-hi-copy .gb-eyebrow{color:#fff}.gb-hi-copy .gb-lead{opacity:.9}.gb-hi-copy .gb-hero-title{margin:.25rem 0}.gb-hi .gb-btn{background:#fff;color:#111;border-color:#fff}.gb-hi .gb-btn-ghost{background:transparent;color:#fff}.gb-hi-copy.gb-align-center .gb-btn-row{justify-content:center}.gb-s-hero-image[class*="gb-minh-"]{min-height:0}.gb-s-hero-image.gb-minh-small .gb-hi{min-height:240px}.gb-s-hero-image.gb-minh-medium .gb-hi{min-height:420px}.gb-s-hero-image.gb-minh-large .gb-hi{min-height:620px}.gb-s-hero-image.gb-minh-full .gb-hi{min-height:max(28rem,calc(100vh - var(--gb-hh,68px)));min-height:max(28rem,var(--gb-fullh))}`,
};

// ---- Hero: search ----
const HeroSearchSchema = HeroCommon.extend({ title: z.string().default("How can we help?"), titleLevel: lvl.default(1), headAlign: HeadAlign, subtitle: z.string().default("Search our guides, stories and answers."), hint: z.string().default("") });
export const heroSearch: SectionDef<typeof HeroSearchSchema> = {
  type: "hero-search", label: "Hero · search", category: "Hero", pages: ["home", "posts", "page", "error"], schema: HeroSearchSchema,
  render(s, ctx, id) {
    return wrap("hero-search", s, ctx, `<div class="gb-hs gb-align-${alignOf(s.headAlign, ctx)}"><h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}<button class="gb-hs-box" type="button" data-ghost-search>${iconSvg("search")} ${esc(s.hint || ctx.t("Search"))}…</button></div>`, id);
  },
  css: `.gb-hs{display:flex;flex-direction:column;align-items:center;gap:.75rem}.gb-hs-box{display:flex;align-items:center;gap:.6rem;width:100%;max-width:32rem;padding:.9rem 1.2rem;font:inherit;font-size:1.05rem;text-align:start;color:var(--gb-muted);background:var(--gb-bg);border:2px solid var(--gb-line);border-radius:999px;cursor:text;box-shadow:var(--gb-shadow)}.gb-hs-box:hover,.gb-hs-box:focus-visible{border-color:var(--gb-brand)}`,
};

// ---- Features: icon list ----
const FeatIconsSchema = Common.extend({
  title: z.string().default("Why join"), titleLevel: lvl.default(2), headAlign: HeadAlign, columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
  items: z.array(z.object({ icon: z.string().max(4).default("✦"), title: z.string(), text: z.string().max(240).default("") })).min(1).max(12)
    .default([{ icon: "🤝", title: "Friendly people", text: "A welcoming crowd of all levels." }, { icon: "📅", title: "Regular events", text: "Something on every month." }, { icon: "📚", title: "Shared resources", text: "Guides and tools made by members." }]),
});
export const featureIcons: SectionDef<typeof FeatIconsSchema> = {
  type: "feature-icons", label: "Features · icon list", category: "Features", pages: ["*"], schema: FeatIconsSchema,
  render(s, ctx, id) {
    return wrap("feature-icons", s, ctx, `${head(s, ctx)}<ul class="gb-fi gb-fi-${s.columns}">${s.items.map((i) => `<li class="gb-fi-i"><span class="gb-fi-icon" aria-hidden="true">${esc(i.icon)}</span><div><h3 class="gb-fi-title">${esc(i.title)}</h3>${i.text ? `<p>${esc(i.text)}</p>` : ""}</div></li>`).join("")}</ul>`, id);
  },
  css: `.gb-fi{list-style:none;margin:0;padding:0;display:grid;gap:1.5rem 2rem;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}.gb-fi-2{grid-template-columns:repeat(auto-fit,minmax(20rem,1fr))}.gb-fi-3{grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}.gb-fi-4{grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))}.gb-fi-i{display:flex;gap:1rem;align-items:flex-start}.gb-fi-icon{display:inline-grid;place-items:center;flex:none;width:2.75rem;height:2.75rem;border-radius:var(--gb-radius);background:var(--gb-surface);font-size:1.4rem}.gb-fi-title{margin:0 0 .25rem;font-size:1.05rem}.gb-fi-i p{margin:0;color:var(--gb-muted)}`,
};

// ---- Features: alternating rows ----
const FeatAltSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ image: z.string().default(""), title: z.string(), text: z.string().max(500).default(""), linkLabel: z.string().max(40).default(""), linkUrl: z.string().default("") })).min(1).max(8)
    .default([{ image: "", title: "Learn together", text: "Workshops and talks for every level.", linkLabel: "", linkUrl: "" }, { image: "", title: "Make things", text: "Hands-on projects with friendly help.", linkLabel: "", linkUrl: "" }]),
});
export const featureAlternating: SectionDef<typeof FeatAltSchema> = {
  type: "feature-alternating", label: "Features · alternating", category: "Features", pages: ["*"], schema: FeatAltSchema,
  render(s, ctx, id) {
    const rows = s.items.map((i, n) => { const d = ctx.dims(i.image); return `<div class="gb-fa-row${n % 2 ? " gb-fa-flip" : ""}"><div class="gb-fa-copy"><h3 class="gb-fa-title">${esc(i.title)}</h3>${i.text ? `<p>${esc(i.text)}</p>` : ""}${i.linkLabel ? `<p><a href="${url(i.linkUrl)}">${esc(i.linkLabel)} →</a></p>` : ""}</div>${i.image ? `<img class="gb-fa-img" src="${ctx.img(i.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : `<div class="gb-fa-img gb-fa-ph"></div>`}</div>`; }).join("");
    return wrap("feature-alternating", s, ctx, `${head(s, ctx)}<div class="gb-fa">${rows}</div>`, id);
  },
  css: `.gb-fa{display:grid;gap:3rem}.gb-fa-row{display:grid;grid-template-columns:1fr 1fr;gap:2.5rem;align-items:center}.gb-fa-flip .gb-fa-copy{order:2}.gb-fa-title{margin:0 0 .5rem;font-size:calc(1.6rem*var(--gb-ts,1))}.gb-fa-copy p{margin:.5rem 0;color:var(--gb-muted)}.gb-fa-img{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:var(--gb-radius)}.gb-fa-ph{background:var(--gb-surface)}@media(max-width:720px){.gb-fa-row{grid-template-columns:1fr;gap:1.25rem}.gb-fa-flip .gb-fa-copy{order:0}}`,
};

// ---- Features: bento grid ----
const BentoSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ title: z.string(), text: z.string().max(240).default(""), image: z.string().default(""), size: z.enum(["small", "wide", "tall"]).default("small") })).min(2).max(9)
    .default([{ title: "Events", text: "Every month.", image: "", size: "wide" }, { title: "Chat", text: "Always on.", image: "", size: "small" }, { title: "Guides", text: "Written by members.", image: "", size: "tall" }, { title: "Friends", text: "Made here.", image: "", size: "small" }]),
});
export const featureBento: SectionDef<typeof BentoSchema> = {
  type: "feature-bento", label: "Features · bento grid", category: "Features", pages: ["*"], schema: BentoSchema,
  render(s, ctx, id) {
    return wrap("feature-bento", s, ctx, `${head(s, ctx)}<ul class="gb-bento">${s.items.map((i) => `<li class="gb-card gb-bt gb-bt-${i.size}">${i.image ? `<img class="gb-bt-img" src="${ctx.img(i.image)}" alt="" loading="lazy">` : ""}<h3 class="gb-bt-title">${esc(i.title)}</h3>${i.text ? `<p>${esc(i.text)}</p>` : ""}</li>`).join("")}</ul>`, id);
  },
  css: `.gb-bento{list-style:none;margin:0;padding:0;display:grid;gap:1rem;grid-template-columns:repeat(4,1fr);grid-auto-rows:10rem;grid-auto-flow:dense}.gb-bt{display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;position:relative}.gb-bt-small{grid-column:span 1}.gb-bt-wide{grid-column:span 2}.gb-bt-tall{grid-row:span 2}.gb-bt-title{margin:0 0 .25rem;font-size:1.15rem}.gb-bt p{margin:0;color:var(--gb-muted)}.gb-bt-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.25}.gb-bt>:not(img){position:relative}@media(max-width:900px){.gb-bento{grid-template-columns:repeat(2,1fr)}}@media(max-width:520px){.gb-bento{grid-template-columns:1fr}.gb-bt-wide{grid-column:span 1}}`,
};

// ---- Pricing: event tickets ----
const TicketSchema = Common.extend({
  title: z.string().default("Tickets"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ name: z.string(), price: z.string().max(20), text: z.string().max(200).default(""), perks: z.array(z.string().max(100)).max(8).default([]), buttonLabel: z.string().max(30).default("Get tickets"), buttonIcon: IconField, buttonIconPos: IconPosField, url: z.string().default(""), highlight: z.boolean().default(false), soldOut: z.boolean().default(false) })).min(1).max(5)
    .default([{ name: "General", price: "$20", text: "Entry to all talks.", perks: ["All sessions", "Lunch included"], buttonLabel: "Get tickets", url: "", highlight: false, soldOut: false }, { name: "Supporter", price: "$45", text: "Help us run more events.", perks: ["All sessions", "Lunch included", "Name on the wall"], buttonLabel: "Get tickets", url: "", highlight: true, soldOut: false }]),
});
export const ticketTiers: SectionDef<typeof TicketSchema> = {
  type: "ticket-tiers", label: "Ticket tiers", category: "Pricing", pages: ["*"], schema: TicketSchema,
  render(s, ctx, id) {
    const li = s.items.map((t) => `<li class="gb-card gb-tk${t.highlight ? " gb-tk-hl" : ""}${t.soldOut ? " gb-tk-out" : ""}"><h3 class="gb-tk-name">${esc(t.name)}</h3><p class="gb-tk-price"><b>${esc(t.price)}</b></p>${t.text ? `<p class="gb-muted">${esc(t.text)}</p>` : ""}${t.perks.length ? `<ul class="gb-tk-perks">${t.perks.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}${t.soldOut ? `<p class="gb-tk-sold"><b>${esc(ctx.t("Sold out"))}</b></p>` : t.url ? `${button({ label: t.buttonLabel, url: t.url, icon: t.buttonIcon, pos: t.buttonIconPos })}` : ""}</li>`).join("");
    return wrap("ticket-tiers", s, ctx, `${head(s, ctx)}<ul class="gb-tks">${li}</ul>`, id);
  },
  css: `.gb-tks{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}.gb-tk{display:flex;flex-direction:column;gap:.5rem;text-align:center}.gb-tk-hl{border:2px solid var(--gb-brand)}.gb-tk-out{opacity:.65}.gb-tk-name{margin:0}.gb-tk-price{margin:0}.gb-tk-price b{font-size:2.2rem;font-family:var(--gb-font-h)}.gb-tk-perks{list-style:none;margin:.5rem 0;padding:0;display:grid;gap:.4rem;flex:1}.gb-tk-perks li::before{content:"✓ ";color:var(--gb-link);font-weight:700}.gb-tk-sold{margin:0;color:var(--gb-muted)}`,
};

// ---- Pricing: donation / support ----
const DON_PORTAL = "/#/portal/support";
const DonateSchema = Common.extend({
  style: z.enum(["plain", "tidy", "card", "bold"]).default("plain").describe("plain: buttons under a heading. tidy: equal-width amount tiles on a soft panel. card: a raised card with an optional picture, a highlighted amount and a reassurance line. bold: a large brand-coloured panel with big amounts and an optional goal bar."),
  linkMode: z.enum(["custom", "ghost"]).default("custom").describe("custom: each amount goes to the link you give it (Stripe Payment Link, PayPal, a bank page…). ghost: one Donate button opens Ghost's own tips and donations form (Portal), paid through your site's Stripe account. That needs Stripe connected and Tips and donations turned on in Ghost Admin (Settings, Growth); without them nothing opens. Ghost's form can't be pre-filled with an amount, so the visitor picks it there."),
  title: z.string().default("Support our work"), titleLevel: lvl.default(2), headAlign: HeadAlign, text: z.string().default("We're run by volunteers. Every contribution helps keep events free."),
  amounts: z.array(z.object({ label: z.string().max(20), url: z.string().default(""), monthlyUrl: z.string().default("").describe("Monthly gift link for this amount (used when \"One-off / Monthly choice\" is on; empty falls back to the link above)."), icon: IconField, iconPos: IconPosField })).min(1).max(6).default([{ label: "$5", url: "" }, { label: "$10", url: "" }, { label: "$25", url: "" }]),
  otherLabel: z.string().default("Other amount"), otherUrl: z.string().default(""), otherMonthlyUrl: z.string().default(""), otherIcon: IconField, otherIconPos: IconPosField,
  frequency: z.boolean().default(false).describe("Custom links only: show a One-off / Monthly choice that switches each amount between its link and its monthly link. Without JavaScript both sets of buttons are shown, each under its own label. Ghost's own form handles monthly gifts itself."),
  donateLabel: z.string().max(40).default("Donate"), donateIcon: IconField, donateIconPos: IconPosField,
  suggested: z.number().int().min(0).max(6).default(0).describe("Card and bold: which amount gets the \"Most popular\" badge and a stronger outline (1 is the first amount, 0 is none)."),
  image: z.string().default(""), imageAlt: z.string().max(200).default("").describe("Leave empty when the picture is only decoration."),
  note: z.string().max(160).default("").describe("Card and bold: a short reassurance line under the buttons, for example \"Receipts provided. Secure checkout.\""),
  goalTarget: z.number().min(0).default(0).describe("Bold: the amount you are raising. 0 hides the goal. You type the numbers yourself; nothing here reads totals from a payment provider, so update them as you go."),
  goalRaised: z.number().min(0).default(0).describe("Bold: how much has been raised so far."),
  goalSupporters: z.number().int().min(0).default(0).describe("Bold: how many people have given. 0 hides the count."),
  goalCurrency: z.string().max(4).default("$"),
  motion: z.boolean().default(true).describe("Bold: fill the goal bar and count up the number when the section scrolls into view, and lift amount buttons on hover. Switched off by visitors who ask for reduced motion."),
});
/** The narrow-column version (the sidebar widget): the panel fills the column, amounts are small tiles that wrap, and the large Bold type is scaled down. Lives here so the Donations section and the widget share one set of rules. */
export const DON_COMPACT_CSS = `.gb-don-compact .gb-don-amts li:last-child{grid-column:1/-1}.gb-don-compact .gb-don-amts{padding-block-start:.5rem}.gb-don-compact .gb-don-badge{position:absolute;inset-block-start:-.75rem;inset-inline:0;z-index:1;margin:0 auto;inline-size:max-content;font-size:.65rem;padding-block:0}.gb-don-compact{max-inline-size:none;margin:0}.gb-don-compact.gb-don-tidy,.gb-don-compact.gb-don-card,.gb-don-compact.gb-don-bold{padding:1.1rem}.gb-don-bold.gb-don-compact{padding:1.25rem}`
  + `.gb-don-compact .gb-don-amts{margin-block-start:1rem;gap:.5rem;grid-template-columns:repeat(auto-fit,minmax(4.5rem,1fr));justify-content:start}.gb-don-compact .gb-don-amts li{min-inline-size:0}.gb-don-compact .gb-btn{min-block-size:2.75rem;overflow-wrap:anywhere}`
  + `.gb-don-compact .gb-lead{margin-inline:0;font-size:.95rem}.gb-don-compact .gb-title,.gb-don-compact .gb-don-title{margin-block:0 .5rem;font-size:1.25rem;line-height:1.2}.gb-don-bold.gb-don-compact .gb-title,.gb-don-bold.gb-don-compact h2{font-size:1.6rem}.gb-don-bold.gb-don-compact .gb-btn{font-size:1rem;min-block-size:2.75rem}`
  + `.gb-don-compact .gb-don-big{font-size:2.25rem}.gb-don-compact .gb-don-raised,.gb-don-compact .gb-don-meta,.gb-don-compact .gb-don-gl{justify-content:start;text-align:start}.gb-don-compact .gb-don-tog{margin-inline:0}.gb-don-compact .gb-don-tog button{min-inline-size:0;padding-inline:.9rem}.gb-don-compact .gb-don-note{font-size:.85rem}`;
const donNum = (n: number): string => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** The Donations styles, also used by the sidebar donation widget. */
export const DON_CSS = `.gb-don{max-width:40rem;margin:0 auto}.gb-don-amts{list-style:none;margin:1.25rem 0 0;padding:0;display:flex;flex-wrap:wrap;gap:.75rem;justify-content:center}`
    + `.gb-don-tidy,.gb-don-card,.gb-don-bold{max-inline-size:44rem;padding:clamp(1.25rem,4vw,2.25rem);border-radius:var(--gb-radius);box-sizing:border-box}`
    + `.gb-don-tidy{background:var(--gb-surface);border:1px solid var(--gb-line)}.gb-don-card{background:var(--gb-bg);border:1px solid var(--gb-line);box-shadow:var(--gb-shadow)}`
    + `.gb-don-tidy .gb-don-amts,.gb-don-card .gb-don-amts,.gb-don-bold .gb-don-amts{display:grid;grid-template-columns:repeat(auto-fit,minmax(6.5rem,1fr));gap:.75rem}`
    + `.gb-don-tidy .gb-btn,.gb-don-card .gb-btn,.gb-don-bold .gb-btn{inline-size:100%;box-sizing:border-box;justify-content:center;min-block-size:2.75rem;font-weight:700;font-variant-numeric:tabular-nums}`
    + `.gb-don-card.gb-don-has-img,.gb-don-bold.gb-don-has-img{display:grid;gap:1.5rem;align-items:center;max-inline-size:60rem}@media (min-width:48rem){.gb-don-card.gb-don-has-img,.gb-don-bold.gb-don-has-img{grid-template-columns:minmax(0,2fr) minmax(0,3fr)}}`
    + `.gb-don-img{inline-size:100%;block-size:auto;border-radius:var(--gb-radius);display:block}`
    + `.gb-don-amts li{position:relative;display:flex;flex-direction:column}.gb-don-sug .gb-btn{outline:3px solid currentColor;outline-offset:2px}.gb-don-badge{align-self:center;margin-block-end:.35rem;padding:.1rem .6rem;border-radius:999px;font-size:.75rem;font-weight:700;background:var(--gb-text);color:var(--gb-bg)}.gb-bg-brand .gb-don-badge{background:var(--gb-on-brand);color:var(--gb-brand)}`
    + `.gb-don-body{min-inline-size:0}.gb-don-note{margin:1rem 0 0;font-size:.9rem;color:var(--gb-muted)}`
    + `.gb-don-bold{padding:clamp(1.75rem,6vw,3.5rem)}.gb-don-bold .gb-don-amts{gap:1rem}.gb-don-bold .gb-btn{border-radius:999px;min-block-size:3.25rem;font-size:1.25rem}.gb-don-bold .gb-don-title,.gb-don-bold h1,.gb-don-bold h2,.gb-don-bold h3{font-size:clamp(2rem,6vw,3.25rem);line-height:1.1}`
    + `.gb-don-goal{margin-block:1.25rem 0}.gb-don-raised{margin:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:.25rem .75rem;justify-content:center}.gb-don-big{font-family:var(--gb-font-h);font-size:clamp(2.25rem,8vw,4rem);line-height:1;font-variant-numeric:tabular-nums}`
    + `.gb-don-bar{text-align:start;block-size:.9rem;border-radius:999px;margin-block:.75rem .5rem;background:color-mix(in srgb,var(--gb-on-brand) 25%,transparent);overflow:hidden}.gb-don-fill{display:block;block-size:100%;inline-size:calc(var(--gb-don-pct) * 1%);border-radius:inherit;background:var(--gb-on-brand)}.gb-don-meta{margin:0;text-align:center;font-weight:600}`
    + `.gb-don-gl{margin:1rem 0 0;font-weight:700;text-align:center}.gb-don-js .gb-don-gl{display:none}.gb-don-js .gb-don-grp[hidden]{display:none}.gb-don-tog{display:flex;justify-content:center;margin-block:1rem 0;gap:.25rem;padding:.25rem;border:2px solid currentColor;border-radius:999px;inline-size:fit-content;margin-inline:auto}`
    + `.gb-don-tog button{font:inherit;font-weight:700;color:inherit;background:transparent;border:0;border-radius:999px;min-block-size:2.75rem;min-inline-size:6rem;padding-inline:1.25rem;cursor:pointer}.gb-don-tog button[aria-pressed="true"]{background:var(--gb-text);color:var(--gb-bg)}.gb-bg-brand .gb-don-tog button[aria-pressed="true"]{background:var(--gb-on-brand);color:var(--gb-brand)}.gb-don-tog button:focus-visible{outline:3px solid currentColor;outline-offset:2px}`
    + `@media (prefers-reduced-motion:no-preference){.gb-don-motion .gb-don-fill{transition:inline-size 1.2s cubic-bezier(.2,.7,.2,1)}.gb-don-motion.gb-don-wait .gb-don-fill{inline-size:0;transition:none}.gb-don-motion .gb-btn{transition:transform .2s,box-shadow .2s}.gb-don-motion .gb-btn:hover{transform:translateY(-3px);box-shadow:var(--gb-shadow)}}`;
type DonSettings = z.infer<typeof DonateSchema>;
/** The donation markup without the section wrapper, shared by the Donations section and the sidebar donation widget. `uid` makes the "Most popular" badge ids unique on the page; `compact` is the narrow-column version (the picture is left out, the panel fills the column, text sits at the start). `fields` adds the editor's click-to-edit hooks, which only the section has. */
export function donationHtml(s: DonSettings, ctx: RenderCtx, uid: string, o: { compact?: boolean; fields?: boolean } = {}): string {
    const compact = !!o.compact, fctx = o.fields === false ? { ...ctx, preview: false } : ctx;
    const ghost = s.linkMode === "ghost";
    const lead = s.text ? `<p class="gb-lead"${F(fctx, "text")}>${esc(s.text)}</p>` : "";
    const portal = (label: string, extra?: { icon?: string; pos?: string; ghost?: boolean }) => button({ label, url: DON_PORTAL, icon: extra?.icon, pos: extra?.pos, ghost: extra?.ghost, extra: 'data-portal="support"' });
    const freq = !ghost && s.frequency, badgeId = `gb-don-b-${uid}`;
    const sug = !ghost && (s.style === "card" || s.style === "bold") && s.suggested >= 1 && s.suggested <= s.amounts.length ? s.suggested - 1 : -1;
    const amts = (monthly: boolean, rich: boolean): string => {
      const bid = monthly ? `${badgeId}-m` : badgeId, u = (a: string, m: string) => (monthly && m ? m : a);
      return `<ul class="gb-don-amts">${s.amounts.map((a, i) => `<li${rich && i === sug ? ' class="gb-don-sug"' : ""}>${rich && i === sug ? `<span class="gb-don-badge" id="${bid}">${esc(ctx.t("Most popular"))}</span>` : ""}${button({ label: a.label, url: u(a.url, a.monthlyUrl), icon: a.icon, pos: a.iconPos, extra: rich && i === sug ? `aria-describedby="${bid}"` : undefined })}</li>`).join("")}${s.otherLabel ? `<li>${button({ label: s.otherLabel, url: u(s.otherUrl, s.otherMonthlyUrl), ghost: true, icon: s.otherIcon, pos: s.otherIconPos })}</li>` : ""}</ul>`;
    };
    const groups = (rich: boolean): string => freq
      ? `<div class="gb-don-freq" data-gb-don-freq data-once="${esc(ctx.t("One-off"))}" data-monthly="${esc(ctx.t("Monthly"))}" data-label="${esc(ctx.t("Gift frequency"))}">${(["once", "monthly"] as const).map((k) => `<div class="gb-don-grp" data-freq="${k}"><p class="gb-don-gl">${esc(ctx.t(k === "once" ? "One-off" : "Monthly"))}</p>${amts(k === "monthly", rich)}</div>`).join("")}</div>`
      : amts(false, rich);
    const hd = head(s, fctx), al = compact ? "start" : alignOf(s.headAlign, ctx), cc = compact ? " gb-don-compact" : "";
    if (s.style === "plain") {
      const list = ghost ? `<ul class="gb-don-amts"><li>${portal(s.donateLabel || "Donate", { icon: s.donateIcon, pos: s.donateIconPos })}</li></ul>` : groups(false);
      return `<div class="gb-don${cc} gb-align-${al}">${hd}${lead}${list}</div>`;
    }
    const bold = s.style === "bold", rich = bold || s.style === "card";
    const items = ghost ? `<ul class="gb-don-amts"><li>${portal(s.donateLabel || "Donate", { icon: s.donateIcon, pos: s.donateIconPos })}</li></ul>` : groups(true);
    const target = s.goalTarget, pct = target > 0 ? Math.min(100, Math.max(0, Math.round((s.goalRaised / target) * 100))) : 0, cur = esc(s.goalCurrency);
    const goal = bold && target > 0 ? `<div class="gb-don-goal"><p class="gb-don-raised"><b class="gb-don-big">${cur}<span data-gb-countup="${s.goalRaised}" data-dec="0">${donNum(Math.round(s.goalRaised))}</span></b> <span>${esc(ctx.t("raised of"))} ${cur}${donNum(target)}</span></p><div class="gb-don-bar" aria-hidden="true"><span class="gb-don-fill" style="--gb-don-pct:${pct}"></span></div><p class="gb-don-meta">${pct}%${s.goalSupporters > 0 ? ` · ${donNum(s.goalSupporters)} ${esc(ctx.t("supporters"))}` : ""}</p></div>` : "";
    const img = rich && !compact && s.image ? `<img class="gb-don-img" src="${ctx.img(s.image)}" alt="${esc(s.imageAlt)}"${(() => { const d = ctx.dims(s.image); return d ? ` width="${d.w}" height="${d.h}"` : ""; })()} loading="lazy">` : "";
    const note = rich && s.note ? `<p class="gb-don-note">${esc(s.note)}</p>` : "";
    const cls = `gb-don gb-don-${s.style}${cc} gb-align-${al}${bold ? " gb-bg-brand" : ""}${bold && s.motion ? " gb-don-motion" : ""}${img ? " gb-don-has-img" : ""}`;
    return `<div class="${cls}"${bold && s.motion ? " data-gb-don" : ""}>${img}<div class="gb-don-body">${hd}${lead}${goal}${items}${note}</div></div>`;
}
export const donation: SectionDef<typeof DonateSchema> = {
  type: "donation", label: "Donations", category: "Pricing", pages: ["*"], schema: DonateSchema,
  render(s, ctx, id) { return wrap("donation", s, ctx, donationHtml(s, ctx, id ?? ""), id); },
  css: DON_CSS,
};

// ---- Conversion: lead magnet ----
const MagnetSchema = Common.extend({
  title: z.string().default("Get the free guide"), titleLevel: lvl.default(2), text: z.string().default("A practical checklist, delivered to your inbox."), image: z.string().default(""),
  bullets: z.array(z.string().max(120)).max(6).default(["Step-by-step checklist", "Printable PDF", "No spam, unsubscribe any time"]),
  placeholder: z.string().default("you@example.com").describe("@unused"), buttonLabel: z.string().default("Send it to me"), buttonIcon: IconField, buttonIconPos: IconPosField, success: z.string().default("Check your inbox to confirm.").describe("@unused"), label: z.string().regex(/^[A-Za-z0-9 _-]{0,40}$/).default("lead-magnet").describe("@unused"),
});
export const leadMagnet: SectionDef<typeof MagnetSchema> = {
  type: "lead-magnet", label: "Lead magnet", category: "Conversion", pages: ["*"], schema: MagnetSchema,
  render(s, ctx, id) {
    const d = ctx.dims(s.image); const img = s.image ? `<img class="gb-lm-img" src="${ctx.img(s.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : "";
    const form = portalSignup("gb-lm-form", s.buttonLabel, s.buttonIcon, s.buttonIconPos);
    return wrap("lead-magnet", s, ctx, `<div class="gb-lm${img ? " gb-lm-has-img" : ""}"><div class="gb-lm-copy"><h${s.titleLevel} class="gb-lm-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${s.bullets.length ? `<ul class="gb-lm-bullets">${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}${form}</div>${img}</div>`, id);
  },
  css: `.gb-lm{display:grid;gap:2.5rem;align-items:center}.gb-lm-copy{min-width:0}.gb-lm-has-img{grid-template-columns:1.2fr 1fr}.gb-lm-title{margin:0 0 .75rem;font-size:calc(1.9rem*var(--gb-ts,1))}.gb-lm-bullets{list-style:none;margin:1rem 0;padding:0;display:grid;gap:.4rem}.gb-lm-bullets li::before{content:"✓ ";color:var(--gb-link);font-weight:700}.gb-lm-form{margin-inline:0}.gb-lm-img{display:block;width:100%;height:auto;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}@media(max-width:720px){.gb-lm-has-img{grid-template-columns:1fr}}`,
};

// ---- Error page: help the visitor get back on track ----
const LostSchema = Common.extend({ title: z.string().default("We couldn't find that page"), titleLevel: lvl.default(1), headAlign: HeadAlign, text: z.string().default("It may have moved. Try searching, or start from one of these."), homeLabel: z.string().default("Back to home"), homeIcon: IconField, homeIconPos: IconPosField, showTopics: z.boolean().default(true), showRecent: z.boolean().default(true) });
export const lostHelp: SectionDef<typeof LostSchema> = {
  type: "error-help", label: "Page not found · help", category: "Error", pages: ["error"], schema: LostSchema,
  render(s, ctx, id) {
    const topics = s.showTopics ? `{{#get "tags" limit="all" include="count.posts" order="count.posts desc"}}<p class="gb-eh-h"><b>${esc(ctx.t("Posts"))}</b></p><ul class="gb-eh-tags">{{#foreach tags visibility="public" limit="8"}}${tagShown(`<li><a href="{{url}}">{{name}}</a></li>`)}{{/foreach}}</ul>{{/get}}` : "";
    const recent = s.showRecent ? `{{#get "posts" limit="4"}}<ul class="gb-eh-list">{{#foreach posts}}<li><a href="{{url}}">{{title}}</a></li>{{/foreach}}</ul>{{/get}}` : "";
    return wrap("error-help", s, ctx, `<div class="gb-eh gb-align-${alignOf(s.headAlign, ctx)}"><p class="gb-eyebrow">{{statusCode}}</p><h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}<p><button class="gb-hs-box gb-eh-search" type="button" data-ghost-search>${iconSvg("search")} ${esc(ctx.t("Search"))}…</button></p>${topics}${recent}<p>${button({ label: s.homeLabel, url: "/", icon: s.homeIcon, pos: s.homeIconPos })}</p></div>`, id);
  },
  css: `.gb-hs-box{display:flex;align-items:center;gap:.6rem;width:100%;max-width:32rem;padding:.9rem 1.2rem;font:inherit;font-size:1.05rem;text-align:start;color:var(--gb-muted);background:var(--gb-bg);border:2px solid var(--gb-line);border-radius:999px;cursor:text}.gb-eh{display:flex;flex-direction:column;align-items:center;gap:.5rem}.gb-eh-search{margin-inline:auto}.gb-eh-h{margin:1rem 0 0}.gb-eh-tags,.gb-eh-list{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.5rem 1rem;justify-content:center}.gb-eh-tags a{display:inline-block;padding:.25rem .8rem;border:1px solid var(--gb-line);border-radius:99px;color:var(--gb-text);text-decoration:none}`,
};

// ---- Hero: carousel of featured posts ----
const HeroCarSchema = HeroCommon.extend({
  source: z.enum(["featured", "latest", "tag"]).default("featured").describe("featured: posts marked Featured in Ghost (falls back to the latest posts if there are none). latest: newest posts. tag: same as latest; set Tag to choose the tag. Tag and Author narrow any source."),
  tag: z.string().regex(/^[a-z0-9-]*$/, "Tag slug: lowercase letters, numbers and dashes").default("").describe("Only posts with this tag (its slug). Works with any source."),
  author: AuthorFilter,
  count: z.number().int().min(2).max(8).default(4),
  height: z.enum(["small", "medium", "large"]).default("medium"),
  overlay: z.enum(["light", "medium", "strong"]).default("medium"), align: Align,
  showTag: z.boolean().default(true), showExcerpt: z.boolean().default(true), showMeta: z.boolean().default(true),
  buttonLabel: z.string().default("Read more"),
  autoplay: z.boolean().default(true).describe("Advance on its own. Stops on hover, focus and for visitors who prefer reduced motion; visitors can always pause."),
  seconds: z.number().int().min(3).max(15).default(6),
  arrows: z.boolean().default(true), dots: z.boolean().default(true),
  label: z.string().default("Featured posts").describe("Name read out by screen readers."),
});
export const heroCarousel: SectionDef<typeof HeroCarSchema> = {
  type: "hero-carousel", label: "Hero · featured posts carousel", category: "Hero", pages: ["home", "posts", "page"], schema: HeroCarSchema,
  render(s, ctx, id) {
    const slidesOf = (prio: boolean) => `{{#foreach posts}}<div class="gb-hc-slide" role="group" aria-roledescription="slide">{{#if feature_image}}<img class="gb-hc-img" ${responsiveSrc("feature_image", "100vw", "l")} alt="" width="1600" height="900" ${prio ? `{{#if @first}}fetchpriority="high" decoding="async"{{else}}loading="lazy"{{/if}}` : `loading="lazy"`}>{{/if}}<div class="gb-hc-shade"></div><div class="gb-hc-copy gb-align-${alignOf(s.align, ctx)}">${s.showTag ? `{{#primary_tag}}{{#match visibility "internal"}}{{else}}<p class="gb-eyebrow">{{name}}</p>{{/match}}{{/primary_tag}}` : ""}<h2 class="gb-hc-title"><a href="{{url}}">{{title}}</a></h2>${s.showExcerpt ? `{{#if excerpt}}<p class="gb-hc-text">{{excerpt words="28"}}</p>{{/if}}` : ""}${s.showMeta ? `<p class="gb-hc-meta">{{#primary_author}}{{name}} · {{/primary_author}}<time datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time></p>` : ""}${s.buttonLabel ? `<div class="gb-btn-row"><a class="gb-btn" href="{{url}}">${esc(s.buttonLabel)}<span class="gb-sr">: {{title}}</span></a></div>` : ""}</div></div>{{/foreach}}`;
    const track = (prio: boolean) => `<div class="gb-hc-track" role="group" tabindex="0" aria-label="${esc(s.label)}">${slidesOf(prio)}</div>`;
    const list = (filter: string, prio = true) => `{{#get "posts" limit="${s.count}"${filter ? ` filter="${filter}"` : ""}}}${track(prio)}{{/get}}`;
    // Tag and author narrow every source. "featured" shows the featured ones, and falls back to the latest (with the same tag/author) when none are featured; Ghost renders an empty get block rather than running {{else}}, so the fallback tests the list itself.
    const narrow = postFilter({ tag: s.tag, author: s.author });
    const body = s.source === "featured" ? `{{#get "posts" filter="${postFilter({ featuredOnly: true, tag: s.tag, author: s.author })}" limit="${s.count}"}}{{#if posts}}${track(true)}{{else}}${list(narrow, false)}{{/if}}{{/get}}` : list(narrow);
    const t = (k: string) => esc(ctx.t(k));
    const ctrl = `<div class="gb-hc-ctrl" hidden>${s.autoplay ? `<button type="button" class="gb-hc-btn gb-hc-pause" data-gb-hc-pause aria-label="${t("Pause slideshow")}"></button>` : ""}${s.arrows ? `<button type="button" class="gb-hc-btn gb-hc-prev" data-gb-hc-prev aria-label="${t("Previous slide")}"></button>` : ""}${s.dots ? `<div class="gb-hc-dots"></div>` : ""}${s.arrows ? `<button type="button" class="gb-hc-btn gb-hc-next" data-gb-hc-next aria-label="${t("Next slide")}"></button>` : ""}</div>`;
    return wrap("hero-carousel", { ...s, width: "full", background: "none", spaceAbove: 0, spaceBelow: 0 }, ctx,
      `<div class="gb-hc gb-hc-${s.height} gb-hco-${s.overlay}" data-gb-carousel data-gb-autoplay="${s.autoplay ? s.seconds : 0}" data-l-pause="${t("Pause slideshow")}" data-l-play="${t("Play slideshow")}" data-l-dot="${t("Go to slide")}" role="region" aria-roledescription="carousel" aria-label="${esc(s.label)}">${body}${ctrl}</div>`, id);
  },
  css: `.gb-hc{position:relative;background:#111;color:#fff}.gb-hc-track{display:flex;list-style:none;margin:0;padding:0;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain}.gb-hc-track::-webkit-scrollbar{display:none}.gb-hc-track:focus-visible{outline:2px solid #fff;outline-offset:-4px}
.gb-hc-slide{position:relative;flex:0 0 100%;scroll-snap-align:start;display:grid;align-items:end;overflow:hidden}.gb-hc-small .gb-hc-slide{min-height:18rem}.gb-hc-medium .gb-hc-slide{min-height:26rem}.gb-hc-large .gb-hc-slide{min-height:36rem}
.gb-hc-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.gb-hc-shade{position:absolute;inset:0}.gb-hco-medium .gb-hc-shade{background:linear-gradient(to top,rgba(0,0,0,.7),rgba(0,0,0,.25))}.gb-hco-light .gb-hc-shade{background:linear-gradient(to top,rgba(0,0,0,.5),rgba(0,0,0,.1))}.gb-hco-strong .gb-hc-shade{background:linear-gradient(to top,rgba(0,0,0,.85),rgba(0,0,0,.5))}
.gb-hc-copy{position:relative;width:100%;max-width:var(--gb-page);margin-inline:auto;padding:3rem 4.5rem 3.5rem;display:flex;flex-direction:column;gap:.6rem;box-sizing:border-box}.gb-hc-copy.gb-align-center{align-items:center;text-align:center}.gb-hc .gb-eyebrow{color:#fff;opacity:.9}.gb-hc-title{font-family:var(--gb-font-h);font-size:calc(clamp(1.75rem,4vw,3rem)*var(--gb-ts,1));line-height:1.15;margin:0;max-width:40rem}.gb-hc-title a{color:#fff;text-decoration:none}.gb-hc-title a:hover{text-decoration:underline}.gb-hc-text{margin:0;max-width:38rem;opacity:.92;font-size:1.1rem}.gb-hc-meta{margin:0;opacity:.85;font-size:.85rem}
.gb-hc .gb-btn{background:#fff;color:#111;border-color:#fff}.gb-hc-copy.gb-align-center .gb-btn-row{justify-content:center}
.gb-hc-ctrl{position:absolute;inset:0;pointer-events:none}.gb-hc-ctrl[hidden]{display:none}.gb-hc-ctrl>*{pointer-events:auto}
.gb-hc-btn{width:2.5rem;height:2.5rem;border-radius:50%;border:1px solid rgba(255,255,255,.7);background:rgba(0,0,0,.45);color:#fff;font-size:1.25rem;line-height:1;cursor:pointer;display:grid;place-items:center;padding:0}.gb-hc-btn:hover{background:rgba(0,0,0,.7)}.gb-hc-btn:focus-visible,.gb-hc-dot:focus-visible{outline:2px solid #fff;outline-offset:2px}
.gb-hc-prev::before{content:"‹"}.gb-hc-next::before{content:"›"}.gb-hc-pause::before{content:"❚❚";font-size:.7rem;letter-spacing:-.1em}.gb-hc-pause[data-paused]::before{content:"▶"}[dir=rtl] .gb-hc-prev,[dir=rtl] .gb-hc-next{transform:scaleX(-1)}
.gb-hc-prev,.gb-hc-next{position:absolute;inset-block-start:50%;margin-block-start:-1.25rem}.gb-hc-prev{inset-inline-start:1rem}.gb-hc-next{inset-inline-end:1rem}.gb-hc-pause{position:absolute;inset-inline-end:1rem;inset-block-end:.9rem;width:2rem;height:2rem}
.gb-hc-dots{position:absolute;inset-inline:0;inset-block-end:.7rem;display:flex;justify-content:center;gap:.2rem;pointer-events:none}.gb-hc-dot{pointer-events:auto}.gb-hc-dot{width:1.5rem;height:1.5rem;padding:0;border:0;background:none;cursor:pointer;display:grid;place-items:center}.gb-hc-dot::before{content:"";width:.6rem;height:.6rem;border-radius:50%;border:1px solid #fff;background:transparent}.gb-hc-dot[aria-current=true]::before{background:#fff}
@media(max-width:720px){.gb-hc-copy{padding:2rem 1rem 3.5rem}.gb-hc-prev,.gb-hc-next{display:none}.gb-hc-small .gb-hc-slide{min-height:16rem}.gb-hc-medium .gb-hc-slide{min-height:22rem}.gb-hc-large .gb-hc-slide{min-height:28rem}}
@media(prefers-reduced-motion:reduce){.gb-hc-track{scroll-behavior:auto}}`,
};


// ---- Two columns: any mix of text, picture, list or quote side by side ----
const col = (p: string, kind: "text" | "image", title: string) => ({
  [`${p}Kind`]: z.enum(["text", "image", "list", "quote"]).default(kind).describe("What goes in this column."),
  [`${p}Eyebrow`]: z.string().default(""),
  [`${p}Title`]: z.string().default(title),
  [`${p}Text`]: z.string().default(kind === "text" ? "Say what matters in a couple of sentences." : ""),
  [`${p}Items`]: z.array(z.string()).max(12).default([]).describe("Bullet points (List kind)."),
  [`${p}Cite`]: z.string().default("").describe("Who said it (Quote kind)."),
  [`${p}ButtonLabel`]: z.string().default(""), [`${p}ButtonUrl`]: z.string().default(""),
  [`${p}Image`]: z.string().default(""), [`${p}ImageAlt`]: z.string().default(""),
  [`${p}Boxed`]: z.boolean().default(false).describe("Put this column in a card."),
});
const TwoColSchema = Common.extend({
  ...col("left", "text", "Our story"), ...col("right", "image", ""),
  titleLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  ratio: z.enum(["equal", "wide-left", "wide-right", "narrow-left", "narrow-right"]).default("equal").describe("How the width is shared. wide-left: left column is twice the right."),
  gap: z.enum(["small", "normal", "large"]).default("normal"),
  colAlign: z.enum(["top", "center", "bottom"]).default("center").describe("Line the columns up at the top, middle or bottom."),
  divider: z.boolean().default(false).describe("A thin line between the columns."),
  reverseOnPhone: z.boolean().default(false).describe("Show the right column first when stacked on a phone."),
} as any);
export const twoColumns: SectionDef<typeof TwoColSchema> = {
  type: "two-columns", label: "Two columns", category: "Content", pages: ["*"], schema: TwoColSchema,
  render(s: any, ctx, id) {
    const lv = s.titleLevel;
    const side = (p: string) => {
      const kind = s[`${p}Kind`]; const T = (k: string) => s[`${p}${k}`];
      let body = "";
      if (kind === "image") {
        const im = T("Image"); const dm = ctx.dims(im);
        body = im ? `<img class="gb-tc-img" src="${ctx.img(im)}" alt="${esc(T("ImageAlt"))}" width="${dm?.w ?? 800}" height="${dm?.h ?? 600}" loading="lazy" decoding="async">${ctx.credit(im) ? `<p class="gb-credit">${esc(ctx.credit(im))}</p>` : ""}` : `<div class="gb-tc-ph" aria-hidden="true"></div>`;
      } else if (kind === "quote") {
        body = `<blockquote class="gb-tc-quote"><p${F(ctx, `${p}Text`)}>${esc(T("Text"))}</p>${T("Cite") ? `<footer>${esc(T("Cite"))}</footer>` : ""}</blockquote>`;
      } else {
        const head = `${T("Eyebrow") ? `<p class="gb-eyebrow">${esc(T("Eyebrow"))}</p>` : ""}${T("Title") ? `<h${lv} class="gb-title gb-tc-title"${F(ctx, `${p}Title`)}>${esc(T("Title"))}</h${lv}>` : ""}`;
        const txt = T("Text") ? `<p class="gb-tc-text"${F(ctx, `${p}Text`)}>${esc(T("Text"))}</p>` : "";
        const list = kind === "list" && T("Items").length ? `<ul class="gb-tc-list">${T("Items").map((i: string) => `<li>${esc(i)}</li>`).join("")}</ul>` : "";
        const btn = T("ButtonLabel") ? button({ label: T("ButtonLabel"), url: T("ButtonUrl") }) : "";
        body = head + txt + list + btn;
      }
      return `<div class="gb-tc-col gb-tc-${kind}${T("Boxed") ? " gb-card gb-tc-boxed" : ""}">${body}</div>`;
    };
    return wrap("two-columns", s, ctx, `<div class="gb-tc gb-tcr-${s.ratio} gb-tcg-${s.gap} gb-tcv-${s.colAlign}${s.divider ? " gb-tc-div" : ""}${s.reverseOnPhone ? " gb-tc-rev" : ""}">${side("left")}${side("right")}</div>`, id);
  },
  css: `.gb-tc{display:grid;grid-template-columns:1fr 1fr;gap:3rem}.gb-tcr-equal{grid-template-columns:1fr 1fr}.gb-tcr-wide-left{grid-template-columns:2fr 1fr}.gb-tcr-wide-right{grid-template-columns:1fr 2fr}.gb-tcr-narrow-left{grid-template-columns:1fr 3fr}.gb-tcr-narrow-right{grid-template-columns:3fr 1fr}
.gb-tcg-small{gap:1.25rem}.gb-tcg-normal{gap:3rem}.gb-tcg-large{gap:5rem}
.gb-tcv-top{align-items:start}.gb-tcv-center{align-items:center}.gb-tcv-bottom{align-items:end}
.gb-tc-col{min-width:0}.gb-tc-image{min-width:0}.gb-tc-title{margin-block-start:0}.gb-tc-text{margin-block:0 1rem}.gb-tc-boxed{padding:1.5rem}
.gb-tc-img{display:block;width:100%;height:auto;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}.gb-tc-ph{aspect-ratio:4/3;background:var(--gb-surface);border-radius:var(--gb-radius)}
.gb-tc-list{margin:0 0 1rem;padding-inline-start:1.25rem}.gb-tc-list li{margin-block:.35rem}
.gb-tc-quote{margin:0;padding-inline-start:1.25rem;border-inline-start:3px solid var(--gb-brand);font-size:1.25rem;font-family:var(--gb-font-h)}.gb-tc-quote p{margin:0}.gb-tc-quote footer{margin-block-start:.75rem;font-size:.9rem;color:var(--gb-muted);font-family:var(--gb-font-b)}
.gb-tc-div>.gb-tc-col+.gb-tc-col{border-inline-start:1px solid var(--gb-line);padding-inline-start:3rem}
@media(max-width:720px){.gb-tc,.gb-tcr-wide-left,.gb-tcr-wide-right,.gb-tcr-narrow-left,.gb-tcr-narrow-right{grid-template-columns:1fr;gap:1.5rem}.gb-tc-rev>.gb-tc-col:last-child{order:-1}.gb-tc-div>.gb-tc-col+.gb-tc-col{border-inline-start:0;padding-inline-start:0}}`,
};

export const EXTRA3_SECTIONS = [heroMinimal, heroImage, heroCarousel, heroSearch, featureIcons, featureAlternating, featureBento, ticketTiers, donation, leadMagnet, lostHelp, twoColumns];
