import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, IconField, IconPosField, iconSvg, embedFrame } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, CardImg, ciClass, HeadAlign, alignOf, asFormat, fmt, validDate } from "./kit.ts";
import { ICONS } from "../icons.ts";

const stars = (n: number) => `<span class="gb-rstars" role="img" aria-label="${n.toFixed(1)} / 5" style="--gb-fill:${Math.round((Math.max(0, Math.min(5, n)) / 5) * 100)}%">★★★★★</span>`;
const STARS_CSS = `.gb-rstars{display:inline-block;letter-spacing:.1em;background:linear-gradient(90deg,#f59e0b var(--gb-fill),var(--gb-line) var(--gb-fill));-webkit-background-clip:text;background-clip:text;color:transparent}`;

// ---- Product grid ----
const GridSchema = Common.extend({
  title: z.string().default("Shop"), titleLevel: lvl.default(2), headAlign: HeadAlign, buttonLabel: z.string().default("View"), cardImage: CardImg,
  items: z.array(z.object({ image: z.string().default(""), name: z.string(), price: z.string().max(20).default(""), badge: z.string().max(20).default(""), url: z.string().default("") })).min(1).max(24)
    .default([{ image: "", name: "Notebook", price: "$12", badge: "New", url: "" }, { image: "", name: "Tote bag", price: "$18", badge: "", url: "" }, { image: "", name: "Mug", price: "$14", badge: "", url: "" }]),
});
export const productGrid: SectionDef<typeof GridSchema> = {
  type: "product-grid", label: "Product grid", category: "Commerce", pages: ["*"], schema: GridSchema,
  render(s, ctx, id) {
    const li = s.items.map((p) => { const d = ctx.dims(p.image); const inner = `<span class="gb-pg-media">${p.image ? `<img class="gb-pg-img" src="${ctx.img(p.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : `<span class="gb-pg-img gb-pg-ph"></span>`}${p.badge ? `<span class="gb-badge gb-pg-badge">${esc(p.badge)}</span>` : ""}</span><span class="gb-pg-body"><b class="gb-pg-name">${esc(p.name)}</b>${p.price ? `<span class="gb-pg-price">${esc(p.price)}</span>` : ""}</span>`; return `<li class="gb-card gb-pg">${p.url ? `<a class="gb-pg-link" href="${url(p.url)}">${inner}</a>` : `<span class="gb-pg-link">${inner}</span>`}</li>`; }).join("");
    return wrap("product-grid", s, ctx, `${head(s, ctx)}<ul class="gb-pgs ${ciClass(s, ctx)}">${li}</ul>`, id);
  },
  css: `.gb-pgs{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))}.gb-pg{padding:0;overflow:hidden}.gb-pg-link{display:block;color:inherit;text-decoration:none}.gb-pg-link:hover .gb-pg-name{color:var(--gb-link)}.gb-pg-media{position:relative;display:block}.gb-pg-img{display:block;width:100%;aspect-ratio:1;object-fit:cover}.gb-pg-ph{background:var(--gb-surface)}.gb-pg-badge{position:absolute;top:.6rem;inset-inline-start:.6rem}.gb-pg-body{display:flex;justify-content:space-between;gap:.75rem;padding:.9rem 1.1rem}.gb-pg-price{font-weight:700}`,
};

// ---- Product feature ----
const FeatSchema = Common.extend({
  image: z.string().default(""), name: z.string().default("The everyday notebook"), titleLevel: lvl.default(2), price: z.string().default("$12"), oldPrice: z.string().default(""), rating: z.number().min(0).max(5).default(4.8), ratingCount: z.string().default("(212)"),
  text: z.string().default("Lay-flat binding, 120 pages of thick paper, and a cover that ages well."), bullets: z.array(z.string().max(120)).max(8).default(["Fountain-pen friendly", "Made from recycled paper", "Ships in 2 days"]),
  buttonLabel: z.string().default("Buy now"), buttonUrl: z.string().default(""), buttonIcon: IconField.default("shopping-cart"), buttonIconPos: IconPosField, imageSide: z.enum(["left", "right"]).default("left"),
});
export const productFeature: SectionDef<typeof FeatSchema> = {
  type: "product-feature", label: "Product spotlight", category: "Commerce", pages: ["*"], schema: FeatSchema,
  render(s, ctx, id) {
    const d = ctx.dims(s.image); const img = s.image ? `<img class="gb-pf-img" src="${ctx.img(s.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : `<div class="gb-pf-img gb-pf-ph" aria-hidden="true"></div>`;
    return wrap("product-feature", s, ctx, `<div class="gb-prod gb-prod-${s.imageSide}">${img}<div class="gb-prod-copy"><h${s.titleLevel} class="gb-prod-name"${F(ctx, "name")}>${esc(s.name)}</h${s.titleLevel}>${s.rating ? `<p class="gb-prod-rate">${stars(s.rating)} <span class="gb-muted">${esc(s.ratingCount)}</span></p>` : ""}<p class="gb-prod-price"><b${F(ctx, "price")}>${esc(s.price)}</b>${s.oldPrice ? ` <s class="gb-muted">${esc(s.oldPrice)}</s>` : ""}</p>${s.text ? `<p${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${s.bullets.length ? `<ul class="gb-prod-list">${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}${s.buttonLabel ? `<p>${button({ label: s.buttonLabel, url: s.buttonUrl, icon: s.buttonIcon, pos: s.buttonIconPos })}</p>` : ""}</div></div>`, id);
  },
  css: `${STARS_CSS}.gb-prod-left{align-items:center}.gb-prod{display:grid;grid-template-columns:1fr 1fr;gap:2.5rem;align-items:center}.gb-prod-right .gb-pf-img{order:2}.gb-pf-img{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:cover;border-radius:var(--gb-radius)}.gb-pf-ph{background:var(--gb-surface)}.gb-prod-copy{min-width:0}.gb-prod-name{margin:0 0 .5rem;font-size:calc(2rem*var(--gb-ts,1))}.gb-prod-rate{margin:.25rem 0}.gb-prod-price{margin:.5rem 0;font-size:1.6rem}.gb-prod-list{margin:1rem 0;padding-inline-start:1.2rem}@media(max-width:720px){.gb-prod{grid-template-columns:1fr;gap:1.25rem}.gb-prod-right .gb-pf-img{order:0}}`,
};

// ---- Trust badges ----
const TrustSchema = Common.extend({
  items: z.array(z.object({ icon: IconField.default("check"), title: z.string(), text: z.string().max(120).default("") })).min(1).max(6)
    .default([{ icon: "shopping-bag", title: "Free shipping", text: "On orders over $40" }, { icon: "arrow-left", title: "30-day returns", text: "No questions asked" }, { icon: "lock", title: "Secure checkout", text: "Encrypted payments" }]),
});
export const trustBadges: SectionDef<typeof TrustSchema> = {
  type: "trust-badges", label: "Trust badges", category: "Commerce", pages: ["*"], schema: TrustSchema,
  render(s, ctx, id) {
    return wrap("trust-badges", s, ctx, `<ul class="gb-tb">${s.items.map((i) => `<li class="gb-tb-i">${i.icon && ICONS[i.icon] ? `<span class="gb-tb-icon">${iconSvg(i.icon)}</span>` : ""}<span><b>${esc(i.title)}</b>${i.text ? `<br><span class="gb-muted">${esc(i.text)}</span>` : ""}</span></li>`).join("")}</ul>`, id);
  },
  css: `.gb-tb{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}.gb-tb-i{display:flex;gap:.9rem;align-items:center}.gb-tb-icon{display:inline-grid;place-items:center;flex:none;width:2.75rem;height:2.75rem;border-radius:50%;background:var(--gb-surface);color:var(--gb-link)}.gb-tb-icon .gb-ico{width:1.4rem;height:1.4rem}`,
};

// ---- Reviews ----
const ReviewsSchema = Common.extend({
  title: z.string().default("Customer reviews"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ rating: z.number().min(1).max(5).default(5), title: z.string().max(100).default(""), text: z.string().max(500), name: z.string().max(60), date: asFormat(z.string().max(30), "date-text").default("") })).min(1).max(12)
    .default([{ rating: 5, title: "Perfect", text: "Exactly what I was looking for.", name: "Sam L.", date: "March 2026" }, { rating: 4, title: "Great value", text: "Good quality for the price.", name: "Priya N.", date: "February 2026" }]),
});
export const reviews: SectionDef<typeof ReviewsSchema> = {
  type: "reviews", label: "Reviews", category: "Commerce", pages: ["*"], schema: ReviewsSchema,
  render(s, ctx, id) {
    const avg = s.items.reduce((a, r) => a + r.rating, 0) / s.items.length;
    return wrap("reviews", s, ctx, `${head(s, ctx)}<p class="gb-rv-avg gb-align-${alignOf(s.headAlign, ctx)}">${stars(avg)} <b>${avg.toFixed(1)}</b> <span class="gb-muted">· ${s.items.length}</span></p><ul class="gb-rvs">${s.items.map((r) => `<li class="gb-card gb-rv"><p class="gb-rv-top">${stars(r.rating)}${r.date ? ` <span class="gb-meta">${esc(validDate(r.date) ? fmt(r.date, { year: "numeric", month: "long", day: "numeric" }) : r.date)}</span>` : ""}</p>${r.title ? `<h3 class="gb-rv-title">${esc(r.title)}</h3>` : ""}<p>${esc(r.text)}</p><p class="gb-muted gb-rv-name">${esc(r.name)}</p></li>`).join("")}</ul>`, id);
  },
  css: `${STARS_CSS}.gb-rv-avg{margin:0 0 1.5rem}.gb-rvs{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}.gb-rv p{margin:.4rem 0}.gb-rv-title{margin:.4rem 0;font-size:1.05rem}.gb-rv-top{display:flex;justify-content:space-between;align-items:center}.gb-rv-name{font-size:.9rem}`,
};

// ---- Category tiles ----
const TilesSchema = Common.extend({
  title: z.string().default("Shop by category"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ image: z.string().default(""), label: z.string(), url: z.string().default("") })).min(2).max(12)
    .default([{ image: "", label: "Stationery", url: "" }, { image: "", label: "Bags", url: "" }, { image: "", label: "Home", url: "" }, { image: "", label: "Gifts", url: "" }]),
});
export const categoryTiles: SectionDef<typeof TilesSchema> = {
  type: "category-tiles", label: "Category tiles", category: "Commerce", pages: ["*"], schema: TilesSchema,
  render(s, ctx, id) {
    const li = s.items.map((t) => { const inner = `${t.image ? `<img class="gb-ct-bg" src="${ctx.img(t.image)}" alt="" loading="lazy">` : ""}<span class="gb-ct-label">${esc(t.label)}</span>`; return `<li class="gb-tile-c">${t.url ? `<a class="gb-tile-a" href="${url(t.url)}">${inner}</a>` : `<span class="gb-tile-a">${inner}</span>`}</li>`; }).join("");
    return wrap("category-tiles", s, ctx, `${head(s, ctx)}<ul class="gb-tiles">${li}</ul>`, id);
  },
  css: `.gb-tile-c{min-width:0}.gb-tiles{list-style:none;margin:0;padding:0;display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))}.gb-tile-a{position:relative;display:flex;align-items:flex-end;min-height:10rem;padding:1rem 1.2rem;border-radius:var(--gb-radius);background:var(--gb-surface);overflow:hidden;color:var(--gb-text);text-decoration:none;font-weight:700;font-size:1.1rem}.gb-ct-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.gb-ct-label{position:relative;padding:.25rem .7rem;border-radius:99px;background:var(--gb-bg)}a.gb-tile-a:hover .gb-ct-label{background:var(--gb-brand);color:var(--gb-on-brand)}`,
};

// ---- Price list / menu ----
const PriceSchema = Common.extend({
  title: z.string().default("Menu"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ group: z.string().max(60).default(""), name: z.string(), text: z.string().max(160).default(""), price: z.string().max(20).default("") })).min(1).max(60)
    .default([{ group: "Coffee", name: "Espresso", text: "", price: "$3" }, { group: "Coffee", name: "Flat white", text: "Double shot, silky milk", price: "$4.5" }, { group: "Cake", name: "Lemon drizzle", text: "Baked daily", price: "$4" }]),
});
export const priceList: SectionDef<typeof PriceSchema> = {
  type: "price-list", label: "Price list / menu", category: "Commerce", pages: ["*"], schema: PriceSchema,
  render(s, ctx, id) {
    const groups: { g: string; rows: typeof s.items }[] = []; for (const r of s.items) { const last = groups[groups.length - 1]; if (last && last.g === r.group) last.rows.push(r); else groups.push({ g: r.group, rows: [r] }); }
    const body = groups.map((g) => `<section class="gb-pl-group">${g.g ? `<h3 class="gb-pl-h">${esc(g.g)}</h3>` : ""}<ul class="gb-pl">${g.rows.map((r) => `<li class="gb-pl-row"><span class="gb-pl-name"><b>${esc(r.name)}</b>${r.text ? `<span class="gb-muted">${esc(r.text)}</span>` : ""}</span><span class="gb-pl-dots" aria-hidden="true"></span><span class="gb-pl-price">${esc(r.price)}</span></li>`).join("")}</ul></section>`).join("");
    return wrap("price-list", s, ctx, `${head(s, ctx)}<div class="gb-pl-wrap">${body}</div>`, id);
  },
  css: `.gb-pl-group{min-width:0}.gb-pl-wrap{max-width:40rem;margin:0 auto;display:grid;gap:2rem}.gb-pl-h{margin:0 0 .5rem;color:var(--gb-link)}.gb-pl{list-style:none;margin:0;padding:0}.gb-pl-row{display:flex;align-items:baseline;gap:.6rem;padding:.55rem 0}.gb-pl-name{display:flex;flex-direction:column}.gb-pl-dots{flex:1;border-bottom:2px dotted var(--gb-line);transform:translateY(-.3em);min-width:1rem}.gb-pl-price{font-weight:700;font-variant-numeric:tabular-nums}`,
};

// ---- Booking (Calendly / Cal.com) ----
const BOOK_HOSTS = ["calendly.com", "cal.com"];
export const bookingEmbed = (raw: string): string | null => { try { const u = new URL(raw.trim()); if (u.protocol !== "https:") return null; const h = u.hostname.replace(/^www\./, ""); return BOOK_HOSTS.includes(h) && u.pathname.length > 1 ? `${u.origin}${u.pathname}${u.search}` : null; } catch { return null; } };
const BookSchema = Common.extend({
  title: z.string().default("Book a time"), titleLevel: lvl.default(2), headAlign: HeadAlign, text: z.string().default("Pick a slot that suits you."), bookingUrl: z.string().default(""), buttonLabel: z.string().default("Book now"), buttonIcon: IconField.default("calendar"), buttonIconPos: IconPosField,
  embed: z.boolean().default(false), height: z.enum(["medium", "large"]).default("large"),
});
export const booking: SectionDef<typeof BookSchema> = {
  type: "booking", label: "Booking", category: "Commerce", pages: ["*"], schema: BookSchema,
  render(s, ctx, id) {
    const src = bookingEmbed(s.bookingUrl); const frame = s.embed && src ? `<div class="gb-bk-frame gb-bk-${s.height}">${embedFrame(ctx, { src, title: s.title })}</div>` : "";
    return wrap("booking", s, ctx, `<div class="gb-bk gb-align-${alignOf(s.headAlign, ctx)}"><h${s.titleLevel} class="gb-bk-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${frame || (s.bookingUrl && s.buttonLabel ? `<p>${button({ label: s.buttonLabel, url: s.bookingUrl, icon: s.buttonIcon, pos: s.buttonIconPos })}</p>` : "")}${frame && s.buttonLabel ? `<p><a href="${url(s.bookingUrl)}">${esc(s.buttonLabel)}</a></p>` : ""}</div>`, id);
  },
  css: `.gb-bk{max-width:48rem;margin:0 auto}.gb-bk-title{margin:0 0 .5rem}.gb-bk-frame{border:1px solid var(--gb-line);border-radius:var(--gb-radius);overflow:hidden;margin:1rem 0}.gb-bk-frame iframe{display:block;width:100%;height:100%;border:0}.gb-bk-medium{height:34rem}.gb-bk-large{height:44rem}`,
};

export const COMMERCE_SECTIONS = [productGrid, productFeature, trustBadges, reviews, categoryTiles, priceList, booking];
