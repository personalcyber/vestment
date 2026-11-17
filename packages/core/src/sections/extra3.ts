import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, btnParts, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl } from "./kit.ts";

const Align = z.enum(["start", "center"]).default("center");
type B = { label: string; url: string; icon?: string; pos?: string };
const btns = (a: B, b: B) => [a.label && button(a), b.label && button({ ...b, ghost: true })].filter(Boolean).join("");

// ---- Hero: minimal page title ----
const HeroMinSchema = Common.extend({ eyebrow: z.string().default(""), title: z.string().default("About us"), titleLevel: lvl.default(1), subtitle: z.string().default("Who we are and what we do."), align: Align });
export const heroMinimal: SectionDef<typeof HeroMinSchema> = {
  type: "hero-minimal", label: "Hero · page title", category: "Hero", pages: ["home", "posts", "page", "tag", "author"], schema: HeroMinSchema,
  render(s, ctx, id) {
    return wrap("hero-minimal", { ...s, paddingTop: s.paddingTop ?? 56, paddingBottom: s.paddingBottom ?? 40 }, ctx, `<div class="gb-hm gb-align-${s.align}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}</div>`, id);
  },
  css: `.gb-hm{display:flex;flex-direction:column;gap:.25rem}.gb-hm.gb-align-start .gb-lead{margin-inline:0}`,
};

// ---- Hero: full-bleed image ----
const HeroImgSchema = Common.extend({
  eyebrow: z.string().default(""), title: z.string().default("A place to belong"), titleLevel: lvl.default(1), subtitle: z.string().default("Join a friendly community built around shared interests."),
  image: z.string().default(""), overlay: z.enum(["light", "medium", "strong"]).default("medium"), align: Align,
  primaryLabel: z.string().default("Join us"), primaryUrl: z.string().default("#/portal/signup"), secondaryLabel: z.string().default(""), secondaryUrl: z.string().default(""),
  primaryIcon: IconField, primaryIconPos: IconPosField, secondaryIcon: IconField, secondaryIconPos: IconPosField,
});
export const heroImage: SectionDef<typeof HeroImgSchema> = {
  type: "hero-image", label: "Hero · full-bleed image", category: "Hero", pages: ["home", "posts", "page"], schema: HeroImgSchema,
  render(s, ctx, id) {
    const d = ctx.dims(s.image); const img = s.image ? `<img class="gb-hi-img" src="${ctx.img(s.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} fetchpriority="high" decoding="async">` : "";
    return wrap("hero-image", { ...s, width: "full", background: "none", paddingTop: 0, paddingBottom: 0 }, ctx, `<div class="gb-hi gb-hi-${s.overlay}">${img}<div class="gb-hi-shade"></div><div class="gb-hi-copy gb-align-${s.align}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}<div class="gb-btn-row">${btns({ label: s.primaryLabel, url: s.primaryUrl, icon: s.primaryIcon, pos: s.primaryIconPos }, { label: s.secondaryLabel, url: s.secondaryUrl, icon: s.secondaryIcon, pos: s.secondaryIconPos })}</div></div></div>`, id);
  },
  css: `.gb-hi{position:relative;display:grid;min-height:28rem;color:#fff;background:var(--gb-brand);overflow:hidden}.gb-hi-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.gb-hi-shade{position:absolute;inset:0;background:rgba(0,0,0,.4)}.gb-hi-medium{--gb-shade:.4}.gb-hi-light .gb-hi-shade{background:rgba(0,0,0,.25)}.gb-hi-strong .gb-hi-shade{background:rgba(0,0,0,.6)}.gb-hi-copy{position:relative;align-self:center;max-width:var(--gb-page);margin:0 auto;padding:4rem 1.25rem;display:flex;flex-direction:column;gap:.75rem;width:100%}.gb-hi-copy .gb-lead,.gb-hi-copy .gb-eyebrow{color:#fff}.gb-hi-copy .gb-lead{opacity:.9}.gb-hi-copy .gb-hero-title{margin:.25rem 0}.gb-hi .gb-btn{background:#fff;color:#111;border-color:#fff}.gb-hi .gb-btn-ghost{background:transparent;color:#fff}.gb-hi-copy.gb-align-center .gb-btn-row{justify-content:center}`,
};

// ---- Hero: search ----
const HeroSearchSchema = Common.extend({ title: z.string().default("How can we help?"), titleLevel: lvl.default(1), subtitle: z.string().default("Search our guides, stories and answers."), hint: z.string().default("") });
export const heroSearch: SectionDef<typeof HeroSearchSchema> = {
  type: "hero-search", label: "Hero · search", category: "Hero", pages: ["home", "posts", "page", "error"], schema: HeroSearchSchema,
  render(s, ctx, id) {
    return wrap("hero-search", { ...s, paddingTop: s.paddingTop ?? 72, paddingBottom: s.paddingBottom ?? 72 }, ctx, `<div class="gb-hs gb-align-center"><h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}<button class="gb-hs-box" type="button" data-ghost-search><span aria-hidden="true">⌕</span> ${esc(s.hint || ctx.t("Search"))}…</button></div>`, id);
  },
  css: `.gb-hs{display:flex;flex-direction:column;align-items:center;gap:.75rem}.gb-hs-box{display:flex;align-items:center;gap:.6rem;width:100%;max-width:32rem;padding:.9rem 1.2rem;font:inherit;font-size:1.05rem;text-align:start;color:var(--gb-muted);background:var(--gb-bg);border:2px solid var(--gb-line);border-radius:999px;cursor:text;box-shadow:var(--gb-shadow)}.gb-hs-box:hover,.gb-hs-box:focus-visible{border-color:var(--gb-brand)}`,
};

// ---- Features: icon list ----
const FeatIconsSchema = Common.extend({
  title: z.string().default("Why join"), titleLevel: lvl.default(2), columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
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
  title: z.string().default(""), titleLevel: lvl.default(2),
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
  title: z.string().default(""), titleLevel: lvl.default(2),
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
  title: z.string().default("Tickets"), titleLevel: lvl.default(2),
  items: z.array(z.object({ name: z.string(), price: z.string().max(20), text: z.string().max(200).default(""), perks: z.array(z.string().max(100)).max(8).default([]), buttonLabel: z.string().max(30).default("Get tickets"), buttonIcon: IconField, buttonIconPos: IconPosField, url: z.string().default(""), highlight: z.boolean().default(false), soldOut: z.boolean().default(false) })).min(1).max(5)
    .default([{ name: "General", price: "$20", text: "Entry to all talks.", perks: ["All sessions", "Lunch included"], buttonLabel: "Get tickets", url: "", highlight: false, soldOut: false }, { name: "Supporter", price: "$45", text: "Help us run more events.", perks: ["All sessions", "Lunch included", "Name on the wall"], buttonLabel: "Get tickets", url: "", highlight: true, soldOut: false }]),
});
export const ticketTiers: SectionDef<typeof TicketSchema> = {
  type: "ticket-tiers", label: "Ticket tiers", category: "Pricing", pages: ["*"], schema: TicketSchema,
  render(s, ctx, id) {
    const li = s.items.map((t) => `<li class="gb-card gb-tk${t.highlight ? " gb-tk-hl" : ""}${t.soldOut ? " gb-tk-out" : ""}"><h3 class="gb-tk-name">${esc(t.name)}</h3><p class="gb-tk-price"><b>${esc(t.price)}</b></p>${t.text ? `<p class="gb-muted">${esc(t.text)}</p>` : ""}${t.perks.length ? `<ul class="gb-tk-perks">${t.perks.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}${t.soldOut ? `<p class="gb-tk-sold"><b>${esc(ctx.t("Sold out"))}</b></p>` : t.url ? `${button({ label: t.buttonLabel, url: t.url, icon: t.buttonIcon, pos: t.buttonIconPos })}` : ""}</li>`).join("");
    return wrap("ticket-tiers", s, ctx, `${head(s, ctx)}<ul class="gb-tks">${li}</ul>`, id);
  },
  css: `.gb-tks{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}.gb-tk{display:flex;flex-direction:column;gap:.5rem;text-align:center}.gb-tk-hl{border:2px solid var(--gb-brand)}.gb-tk-out{opacity:.65}.gb-tk-name{margin:0}.gb-tk-price{margin:0}.gb-tk-price b{font-size:2.2rem;font-family:var(--gb-font-h)}.gb-tk-perks{list-style:none;margin:.5rem 0;padding:0;display:grid;gap:.4rem;flex:1}.gb-tk-perks li::before{content:"✓ ";color:var(--gb-brand);font-weight:700}.gb-tk-sold{margin:0;color:var(--gb-muted)}`,
};

// ---- Pricing: donation / support ----
const DonateSchema = Common.extend({
  title: z.string().default("Support our work"), titleLevel: lvl.default(2), text: z.string().default("We're run by volunteers. Every contribution helps keep events free."),
  amounts: z.array(z.object({ label: z.string().max(20), url: z.string().default(""), icon: IconField, iconPos: IconPosField })).min(1).max(6).default([{ label: "$5", url: "" }, { label: "$10", url: "" }, { label: "$25", url: "" }]),
  otherLabel: z.string().default("Other amount"), otherUrl: z.string().default(""), otherIcon: IconField, otherIconPos: IconPosField,
});
export const donation: SectionDef<typeof DonateSchema> = {
  type: "donation", label: "Donations", category: "Pricing", pages: ["*"], schema: DonateSchema,
  render(s, ctx, id) {
    return wrap("donation", s, ctx, `<div class="gb-don gb-align-center">${head(s, ctx)}${s.text ? `<p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}<ul class="gb-don-amts">${s.amounts.map((a) => `<li>${button({ label: a.label, url: a.url, icon: a.icon, pos: a.iconPos })}</li>`).join("")}${s.otherLabel ? `<li>${button({ label: s.otherLabel, url: s.otherUrl, ghost: true, icon: s.otherIcon, pos: s.otherIconPos })}</li>` : ""}</ul></div>`, id);
  },
  css: `.gb-don{max-width:40rem;margin:0 auto}.gb-don-amts{list-style:none;margin:1.25rem 0 0;padding:0;display:flex;flex-wrap:wrap;gap:.75rem;justify-content:center}`,
};

// ---- Conversion: lead magnet ----
const MagnetSchema = Common.extend({
  title: z.string().default("Get the free guide"), titleLevel: lvl.default(2), text: z.string().default("A practical checklist, delivered to your inbox."), image: z.string().default(""),
  bullets: z.array(z.string().max(120)).max(6).default(["Step-by-step checklist", "Printable PDF", "No spam, unsubscribe any time"]),
  placeholder: z.string().default("you@example.com"), buttonLabel: z.string().default("Send it to me"), buttonIcon: IconField, buttonIconPos: IconPosField, success: z.string().default("Check your inbox to confirm."), label: z.string().regex(/^[A-Za-z0-9 _-]{0,40}$/).default("lead-magnet"),
});
export const leadMagnet: SectionDef<typeof MagnetSchema> = {
  type: "lead-magnet", label: "Lead magnet", category: "Conversion", pages: ["*"], schema: MagnetSchema,
  render(s, ctx, id) {
    const d = ctx.dims(s.image); const img = s.image ? `<img class="gb-lm-img" src="${ctx.img(s.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : "";
    const form = `<form class="gb-form gb-lm-form" data-members-form="subscribe"${s.label ? ` data-members-label="${esc(s.label)}"` : ""}><label class="gb-sr" for="gb-lm-${esc(id ?? "x")}">Email</label><input id="gb-lm-${esc(id ?? "x")}" data-members-email type="email" required placeholder="${esc(s.placeholder)}" autocomplete="email"><button class="gb-btn${btnParts(s.buttonLabel, s.buttonIcon, s.buttonIconPos).cls}" type="submit"><span class="gb-idle">${btnParts(s.buttonLabel, s.buttonIcon, s.buttonIconPos).inner}</span><span class="gb-busy">…</span></button><p class="gb-ok">${esc(s.success)}</p><p class="gb-err" data-members-error></p></form>`;
    return wrap("lead-magnet", s, ctx, `<div class="gb-lm${img ? " gb-lm-has-img" : ""}"><div class="gb-lm-copy"><h${s.titleLevel} class="gb-lm-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${s.bullets.length ? `<ul class="gb-lm-bullets">${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}${form}</div>${img}</div>`, id);
  },
  css: `.gb-lm{display:grid;gap:2.5rem;align-items:center}.gb-lm-copy{min-width:0}.gb-lm-has-img{grid-template-columns:1.2fr 1fr}.gb-lm-title{margin:0 0 .75rem;font-size:calc(1.9rem*var(--gb-ts,1))}.gb-lm-bullets{list-style:none;margin:1rem 0;padding:0;display:grid;gap:.4rem}.gb-lm-bullets li::before{content:"✓ ";color:var(--gb-brand);font-weight:700}.gb-lm-form{margin-inline:0}.gb-lm-img{display:block;width:100%;height:auto;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}@media(max-width:720px){.gb-lm-has-img{grid-template-columns:1fr}}`,
};

// ---- Error page: help the visitor get back on track ----
const LostSchema = Common.extend({ title: z.string().default("We couldn't find that page"), titleLevel: lvl.default(1), text: z.string().default("It may have moved. Try searching, or start from one of these."), homeLabel: z.string().default("Back to home"), homeIcon: IconField, homeIconPos: IconPosField, showTopics: z.boolean().default(true), showRecent: z.boolean().default(true) });
export const lostHelp: SectionDef<typeof LostSchema> = {
  type: "error-help", label: "Page not found · help", category: "Error", pages: ["error"], schema: LostSchema,
  render(s, ctx, id) {
    const topics = s.showTopics ? `{{#get "tags" limit="8" order="count.posts desc"}}<p class="gb-eh-h"><b>${esc(ctx.t("Posts"))}</b></p><ul class="gb-eh-tags">{{#foreach tags}}<li><a href="{{url}}">{{name}}</a></li>{{/foreach}}</ul>{{/get}}` : "";
    const recent = s.showRecent ? `{{#get "posts" limit="4"}}<ul class="gb-eh-list">{{#foreach posts}}<li><a href="{{url}}">{{title}}</a></li>{{/foreach}}</ul>{{/get}}` : "";
    return wrap("error-help", s, ctx, `<div class="gb-eh gb-align-center"><p class="gb-eyebrow">{{statusCode}}</p><h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}<p><button class="gb-hs-box gb-eh-search" type="button" data-ghost-search><span aria-hidden="true">⌕</span> ${esc(ctx.t("Search"))}…</button></p>${topics}${recent}<p>${button({ label: s.homeLabel, url: "/", icon: s.homeIcon, pos: s.homeIconPos })}</p></div>`, id);
  },
  css: `.gb-hs-box{display:flex;align-items:center;gap:.6rem;width:100%;max-width:32rem;padding:.9rem 1.2rem;font:inherit;font-size:1.05rem;text-align:start;color:var(--gb-muted);background:var(--gb-bg);border:2px solid var(--gb-line);border-radius:999px;cursor:text}.gb-eh{display:flex;flex-direction:column;align-items:center;gap:.5rem}.gb-eh-search{margin-inline:auto}.gb-eh-h{margin:1rem 0 0}.gb-eh-tags,.gb-eh-list{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.5rem 1rem;justify-content:center}.gb-eh-tags a{display:inline-block;padding:.25rem .8rem;border:1px solid var(--gb-line);border-radius:99px;color:var(--gb-text);text-decoration:none}`,
};

export const EXTRA3_SECTIONS = [heroMinimal, heroImage, heroSearch, featureIcons, featureAlternating, featureBento, ticketTiers, donation, leadMagnet, lostHelp];
