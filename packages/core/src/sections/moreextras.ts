import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, HeadAlign } from "./kit.ts";
import { TABS_CSS } from "./interactive.ts";
import { LIGHTBOX_CSS } from "./social.ts";

const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);

// ---- Pricing with a monthly / yearly switch (works without JavaScript) ----
const PlanZ = z.object({ name: z.string().max(40), monthly: z.string().max(20), yearly: z.string().max(20), features: z.string().max(800).default(""), buttonLabel: z.string().max(30).default("Choose plan"), url: z.string().default("#/portal/signup"), badge: z.string().max(24).default("") });
const BillingSchema = Common.extend({
  title: z.string().default("Simple pricing"), titleLevel: lvl.default(2), headAlign: HeadAlign, monthlyLabel: z.string().default("Monthly"), yearlyLabel: z.string().default("Yearly"), saveNote: z.string().max(30).default("Save 20%"), startYearly: z.boolean().default(false),
  plans: z.array(PlanZ).min(1).max(4).default([{ name: "Free", monthly: "$0", yearly: "$0", features: "Weekly newsletter\nPublic archive", buttonLabel: "Join free", url: "#/portal/signup", badge: "" }, { name: "Member", monthly: "$8", yearly: "$80", features: "Everything in Free\nMembers-only posts\nCommunity chat", buttonLabel: "Become a member", url: "#/portal/signup", badge: "Popular" }]),
});
export const pricingToggle: SectionDef<typeof BillingSchema> = {
  type: "pricing-toggle", label: "Pricing with billing switch", category: "Pricing", pages: ["*"], schema: BillingSchema,
  render(s, ctx, id) {
    const k = esc(id ?? "x");
    const plan = (p: z.infer<typeof PlanZ>) => `<li class="gb-bp gb-card${p.badge ? " gb-bp-hl" : ""}">${p.badge ? `<span class="gb-badge">${esc(p.badge)}</span>` : ""}<h3 class="gb-bp-name">${esc(p.name)}</h3><p class="gb-bp-price"><b class="gb-bp-m">${esc(p.monthly)}</b><b class="gb-bp-y">${esc(p.yearly)}</b><span class="gb-muted gb-bp-m"> / ${esc(ctx.t("month"))}</span><span class="gb-muted gb-bp-y"> / ${esc(ctx.t("year"))}</span></p>${lines(p.features).length ? `<ul class="gb-bp-list">${lines(p.features).map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}${button({ label: p.buttonLabel, url: p.url, ghost: !p.badge })}</li>`;
    return wrap("pricing-toggle", s, ctx, `${head(s, ctx)}<div class="gb-bt"><input class="gb-sr gb-bt-rm" type="radio" name="gb-bill-${k}" id="gb-bill-m-${k}"${s.startYearly ? "" : " checked"}><input class="gb-sr gb-bt-ry" type="radio" name="gb-bill-${k}" id="gb-bill-y-${k}"${s.startYearly ? " checked" : ""}><div class="gb-bt-switch" role="group"><label class="gb-bt-lm" for="gb-bill-m-${k}">${esc(s.monthlyLabel)}</label><label class="gb-bt-ly" for="gb-bill-y-${k}">${esc(s.yearlyLabel)}${s.saveNote ? ` <span class="gb-bt-save">${esc(s.saveNote)}</span>` : ""}</label></div><ul class="gb-bp-grid gb-bp-n${s.plans.length}">${s.plans.map(plan).join("")}</ul></div>`, id);
  },
  css: `.gb-bt{position:relative}.gb-bt-switch{display:flex;width:max-content;max-width:100%;margin:0 auto 1.75rem;padding:.25rem;border:1px solid var(--gb-line);border-radius:99px;background:var(--gb-surface)}.gb-bt-switch label{padding:.45rem 1.1rem;border-radius:99px;cursor:pointer;font-weight:600;color:var(--gb-muted);white-space:nowrap}.gb-bt-save{font-size:.75em;color:color-mix(in srgb,var(--gb-ok) 70%,var(--gb-text));font-weight:700}
.gb-bt-rm:checked~.gb-bt-switch .gb-bt-lm,.gb-bt-ry:checked~.gb-bt-switch .gb-bt-ly{background:var(--gb-brand);color:var(--gb-on-brand)}.gb-bt-rm:checked~.gb-bt-switch .gb-bt-lm .gb-bt-save,.gb-bt-ry:checked~.gb-bt-switch .gb-bt-ly .gb-bt-save{color:inherit}.gb-bt-rm:focus-visible~.gb-bt-switch .gb-bt-lm,.gb-bt-ry:focus-visible~.gb-bt-switch .gb-bt-ly{outline:2px solid var(--gb-link);outline-offset:2px}
.gb-bt-rm:checked~.gb-bp-grid .gb-bp-y,.gb-bt-ry:checked~.gb-bp-grid .gb-bp-m{display:none}.gb-bp-grid{list-style:none;margin:0 auto;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));max-width:60rem;align-items:stretch}.gb-bp-n1{max-width:22rem}.gb-bp-n3{max-width:64rem}.gb-bp-n2{max-width:42rem}
.gb-bp{display:flex;flex-direction:column;gap:.6rem;position:relative;padding:1.5rem}.gb-bp-hl{border-color:var(--gb-brand);box-shadow:0 0 0 2px color-mix(in srgb,var(--gb-brand) 40%,transparent)}.gb-bp-name{margin:0}.gb-bp-price{margin:0;font-size:1rem}.gb-bp-price b{font-size:2.2rem;font-family:var(--gb-font-h)}.gb-bp-list{list-style:none;margin:.25rem 0 .75rem;padding:0;display:grid;gap:.4rem;flex:1}.gb-bp-list li{padding-inline-start:1.4rem;position:relative}.gb-bp-list li::before{content:"✓";position:absolute;inset-inline-start:0;color:var(--gb-ok);font-weight:700}`,
};

// ---- A bar that slides in after the reader has scrolled ----
const StickySchema = Common.extend({
  text: z.string().max(200).default("Get every new post in your inbox."), buttonLabel: z.string().default("Subscribe"), buttonUrl: z.string().default("#/portal/signup"), showAfter: z.number().int().min(0).max(5000).default(400).describe("How far the reader scrolls, in pixels, before the bar appears."),
  position: z.enum(["bottom", "top"]).default("bottom"), tone: z.enum(["brand", "dark", "light"]).default("brand"), dismiss: z.boolean().default(true).describe("A close button; the reader's browser remembers it."),
});
export const stickyCta: SectionDef<typeof StickySchema> = {
  type: "sticky-cta", label: "Sticky call-to-action bar", category: "Conversion", pages: ["*"], schema: StickySchema,
  render(s, ctx, id) {
    const key = `${s.text}|${s.buttonLabel}`; let h = 5381; for (let i = 0; i < key.length; i++) h = ((h * 33) ^ key.charCodeAt(i)) >>> 0;
    const bar = `<div class="gb-sc gb-sct-${s.tone} gb-scp-${s.position}${ctx.preview ? " gb-sc-static" : ""}" data-gb-sticky="${h.toString(36)}" data-after="${s.showAfter}"${ctx.preview ? "" : " hidden"} role="region" aria-label="${esc(s.buttonLabel)}"><p class="gb-sc-text"${F(ctx, "text")}>${esc(s.text)}</p>${button({ label: s.buttonLabel, url: s.buttonUrl, extra: 'data-portal="signup"' })}${s.dismiss ? `<button type="button" class="gb-sc-x" data-gb-sticky-close aria-label="${esc(ctx.t("Close"))}">×</button>` : ""}</div>`;
    return wrap("sticky-cta", s, ctx, bar, id);
  },
  css: `.gb-sc{position:fixed;inset-inline:0;z-index:40;display:flex;flex-wrap:wrap;gap:.6rem 1.25rem;align-items:center;justify-content:center;padding-block:.7rem;padding-inline:1rem 3rem;box-shadow:0 0 18px rgba(0,0,0,.25)}.gb-sc[hidden]{display:none}.gb-scp-bottom{inset-block-end:0}.gb-scp-top{inset-block-start:0}.gb-sc-text{margin:0;font-weight:600}
.gb-sct-brand{background:var(--gb-brand);color:var(--gb-on-brand)}.gb-sct-brand .gb-btn{background:var(--gb-on-brand);color:var(--gb-brand);border-color:var(--gb-on-brand)}.gb-sct-dark{background:#111827;color:#fff}.gb-sct-light{background:var(--gb-bg);color:var(--gb-text);border-block:1px solid var(--gb-line)}
.gb-sc-x{position:absolute;inset-inline-end:.6rem;inset-block-start:50%;transform:translateY(-50%);width:2rem;height:2rem;padding:0;border:0;border-radius:50%;background:none;color:inherit;font-size:1.4rem;line-height:1;cursor:pointer}.gb-sc-x:hover{background:color-mix(in srgb,currentColor 18%,transparent)}.gb-sc-static{position:relative;inset:auto;box-shadow:none;border-radius:var(--gb-radius)}`,
};

// ---- Code in several languages, as tabs ----
const CodeTabsSchema = Common.extend({
  title: z.string().default("Try it"), titleLevel: lvl.default(2), headAlign: HeadAlign, showCopy: z.boolean().default(true),
  items: z.array(z.object({ label: z.string().max(24), file: z.string().max(60).default(""), code: z.string().max(4000) })).min(2).max(6).default([{ label: "curl", file: "", code: "curl https://example.com/api/posts \\\n  -H \"Authorization: Bearer TOKEN\"" }, { label: "JavaScript", file: "app.js", code: "const res = await fetch(\"/api/posts\");\nconst posts = await res.json();" }, { label: "Python", file: "app.py", code: "import requests\nposts = requests.get(\"/api/posts\").json()" }]),
});
export const codeTabs: SectionDef<typeof CodeTabsSchema> = {
  type: "code-tabs", label: "Code in tabs", category: "Docs", pages: ["*"], schema: CodeTabsSchema,
  render(s, ctx, id) {
    const k = esc(id ?? "x");
    const list = s.items.map((i, n) => `<button class="gb-tab" type="button" role="tab" id="gb-tab-${k}-${n}" aria-controls="gb-panel-${k}-${n}" aria-selected="${n === 0}" tabindex="${n === 0 ? 0 : -1}" data-gb-tab>${esc(i.label)}</button>`).join("");
    const panels = s.items.map((i, n) => `<div class="gb-tabpanel gb-ct-panel" role="tabpanel" id="gb-panel-${k}-${n}" aria-labelledby="gb-tab-${k}-${n}"${n === 0 ? "" : " data-gb-later"}><div class="gb-ct-bar"><span class="gb-ct-file">${esc(i.file || i.label)}</span>${s.showCopy ? `<button type="button" class="gb-ct-copy" data-gb-copycode data-done="${esc(ctx.t("Copied"))}">${esc(ctx.t("Copy"))}</button>` : ""}</div><pre class="gb-ct-pre" tabindex="0"><code>${esc(i.code)}</code></pre></div>`).join("");
    return wrap("code-tabs", s, ctx, `${head(s, ctx)}<div class="gb-tabs gb-ct" data-gb-tabs><div class="gb-tablist" role="tablist" aria-label="${esc(s.title || "Code")}" hidden>${list}</div>${panels}</div>`, id);
  },
  css: `${TABS_CSS}.gb-ct{--gb-code-bg:#0d1117;--gb-code-fg:#e6edf3;--gb-code-bar:#161b22}.gb-ct-panel{border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-code-bg)}.gb-ct-bar{display:flex;justify-content:space-between;align-items:center;padding:.35rem .8rem;background:var(--gb-code-bar);color:#9ca3af;font-size:.8rem}.gb-ct-file{font-family:var(--gb-font-b);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gb-ct-copy{background:none;border:1px solid currentColor;color:inherit;border-radius:4px;padding:.15rem .6rem;min-height:24px;cursor:pointer}.gb-ct-copy:hover{color:#fff}
.gb-ct-pre{margin:0;padding:1rem;overflow:auto;color:var(--gb-code-fg);font-size:.9rem;line-height:1.55;tab-size:2}.gb-ct-pre code{background:none;padding:0;color:inherit}`,
};

// ---- API endpoints ----
const EndpointSchema = Common.extend({
  title: z.string().default("Endpoints"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"), path: z.string().max(120), text: z.string().max(200).default("") })).min(1).max(20)
    .default([{ method: "GET", path: "/api/posts", text: "List posts." }, { method: "POST", path: "/api/posts", text: "Create a post." }, { method: "DELETE", path: "/api/posts/{id}", text: "Delete a post." }]),
});
export const apiEndpoints: SectionDef<typeof EndpointSchema> = {
  type: "api-endpoints", label: "API endpoints", category: "Docs", pages: ["*"], schema: EndpointSchema,
  render(s, ctx, id) {
    return wrap("api-endpoints", s, ctx, `${head(s, ctx)}<ul class="gb-ep">${s.items.map((i) => `<li class="gb-ep-row"><span class="gb-ep-m gb-epm-${i.method.toLowerCase()}">${i.method}</span><code class="gb-ep-path">${esc(i.path)}</code>${i.text ? `<span class="gb-ep-text">${esc(i.text)}</span>` : ""}</li>`).join("")}</ul>`, id);
  },
  css: `.gb-ep{list-style:none;margin:0 auto;padding:0;max-width:52rem;display:grid;gap:.5rem}.gb-ep-row{display:grid;grid-template-columns:5rem minmax(0,1.3fr) minmax(0,1fr);gap:.5rem 1rem;align-items:center;padding:.6rem .9rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-ep-m{font-size:.75rem;font-weight:800;letter-spacing:.04em;text-align:center;padding:.2rem 0;border-radius:6px;color:var(--gb-text);background:var(--gb-line)}
.gb-epm-get{background:color-mix(in srgb,var(--gb-info) 20%,transparent)}.gb-epm-post{background:color-mix(in srgb,var(--gb-ok) 20%,transparent)}.gb-epm-put,.gb-epm-patch{background:color-mix(in srgb,var(--gb-warn) 22%,transparent)}.gb-epm-delete{background:color-mix(in srgb,var(--gb-bad) 20%,transparent)}.gb-ep-path{overflow-wrap:anywhere;font-size:.9rem}.gb-ep-text{color:var(--gb-muted);font-size:.9rem}
@media(max-width:640px){.gb-ep-row{grid-template-columns:5rem 1fr}.gb-ep-text{grid-column:1/-1}}`,
};

// ---- Locations ----
const LocationsSchema = Common.extend({
  title: z.string().default("Find us"), titleLevel: lvl.default(2), headAlign: HeadAlign, directionsLabel: z.string().default("Get directions"),
  items: z.array(z.object({ name: z.string().max(60), address: z.string().max(160).default(""), phone: z.string().max(30).default(""), email: z.string().max(80).default(""), hours: z.string().max(300).default("") })).min(1).max(8)
    .default([{ name: "Main street shop", address: "12 Main Street, Springfield", phone: "+1 555 0100", email: "", hours: "Mon–Fri 9:00–17:00\nSat 10:00–14:00" }, { name: "Riverside kiosk", address: "3 River Walk, Springfield", phone: "", email: "", hours: "Daily 8:00–12:00" }]),
});
export const locations: SectionDef<typeof LocationsSchema> = {
  type: "locations", label: "Locations", category: "Info", pages: ["*"], schema: LocationsSchema,
  render(s, ctx, id) {
    const card = (i: (typeof s.items)[number]) => `<li class="gb-loc gb-card"><h3 class="gb-loc-name">${esc(i.name)}</h3>${i.address ? `<p class="gb-loc-addr">${esc(i.address)}</p>` : ""}${lines(i.hours).length ? `<ul class="gb-loc-hours">${lines(i.hours).map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}<p class="gb-loc-links">${i.phone ? `<a href="tel:${esc(i.phone.replace(/[^+\d]/g, ""))}">${esc(i.phone)}</a>` : ""}${i.email ? `<a href="mailto:${esc(i.email)}">${esc(i.email)}</a>` : ""}${i.address ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(i.address)}" rel="noopener" target="_blank">${esc(s.directionsLabel)}</a>` : ""}</p></li>`;
    return wrap("locations", s, ctx, `${head(s, ctx)}<ul class="gb-loc-grid">${s.items.map(card).join("")}</ul>`, id);
  },
  css: `.gb-loc-grid{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}.gb-loc{display:flex;flex-direction:column;gap:.5rem}.gb-loc-name{margin:0}.gb-loc-addr{margin:0;color:var(--gb-muted)}.gb-loc-hours{list-style:none;margin:0;padding:0;font-size:.95rem;display:grid;gap:.15rem}.gb-loc-links{margin:auto 0 0;display:flex;flex-wrap:wrap;gap:.3rem 1rem;padding-top:.5rem}.gb-loc-links a{color:var(--gb-link)}`,
};

// ---- KPI cards ----
const KpiSchema = Common.extend({
  title: z.string().default("At a glance"), titleLevel: lvl.default(2), headAlign: HeadAlign, goodIs: z.enum(["up", "down"]).default("up").describe("Which direction is good news: it decides the colour of each change."),
  items: z.array(z.object({ label: z.string().max(40), value: z.string().max(20), change: z.string().max(20).default(""), trend: z.enum(["up", "down", "flat"]).default("up"), note: z.string().max(60).default("") })).min(2).max(8)
    .default([{ label: "Subscribers", value: "12,480", change: "12%", trend: "up", note: "vs last month" }, { label: "Open rate", value: "58%", change: "3 pts", trend: "up", note: "" }, { label: "Unsubscribes", value: "0.4%", change: "0.1 pts", trend: "down", note: "" }, { label: "Posts", value: "214", change: "", trend: "flat", note: "all time" }]),
});
export const kpiCards: SectionDef<typeof KpiSchema> = {
  type: "kpi-cards", label: "Number cards with change", category: "Features", pages: ["*"], schema: KpiSchema,
  render(s, ctx, id) {
    const card = (i: (typeof s.items)[number]) => { const good = i.trend === "flat" ? "flat" : (i.trend === s.goodIs ? "good" : "bad"); const arrow = i.trend === "up" ? "▲" : i.trend === "down" ? "▼" : "–"; const word = i.trend === "up" ? ctx.t("up") : i.trend === "down" ? ctx.t("down") : "";
      return `<li class="gb-kp2 gb-card"><p class="gb-kp2-label">${esc(i.label)}</p><p class="gb-kp2-value">${esc(i.value)}</p>${i.change || i.note ? `<p class="gb-kp2-chg gb-kp2-${good}">${i.change ? `<span aria-hidden="true">${arrow}</span><span class="gb-sr">${esc(word)} </span>${esc(i.change)}` : ""}${i.note ? ` <span class="gb-muted">${esc(i.note)}</span>` : ""}</p>` : ""}</li>`; };
    return wrap("kpi-cards", s, ctx, `${head(s, ctx)}<ul class="gb-kp2-grid">${s.items.map(card).join("")}</ul>`, id);
  },
  css: `.gb-kp2-grid{list-style:none;margin:0;padding:0;display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr))}.gb-kp2{padding:1.1rem 1.25rem}.gb-kp2-label{margin:0;color:var(--gb-muted);font-size:.9rem}.gb-kp2-value{margin:.15rem 0;font-family:var(--gb-font-h);font-weight:800;font-size:2rem;line-height:1.1}.gb-kp2-chg{margin:0;font-size:.85rem;font-weight:600}.gb-kp2-good{color:var(--gb-ok)}.gb-kp2-bad{color:var(--gb-bad)}.gb-kp2-flat{color:var(--gb-muted)}.gb-kp2-chg .gb-muted{font-weight:400}`,
};

// ---- Logo ticker ----
const LogoTickerSchema = Common.extend({
  title: z.string().default("Trusted by"), titleLevel: lvl.default(2), headAlign: HeadAlign, speed: z.enum(["slow", "normal", "fast"]).default("normal"), grayscale: z.boolean().default(true),
  items: z.array(z.object({ name: z.string().max(40), image: z.string().default(""), url: z.string().default("") })).min(3).max(20).default([{ name: "Northwind", image: "", url: "" }, { name: "Contoso", image: "", url: "" }, { name: "Fabrikam", image: "", url: "" }, { name: "Tailspin", image: "", url: "" }, { name: "Litware", image: "", url: "" }]),
});
export const logoTicker: SectionDef<typeof LogoTickerSchema> = {
  type: "logo-ticker", label: "Logo ticker", category: "Content", pages: ["*"], schema: LogoTickerSchema,
  render(s, ctx, id) {
    const item = (i: (typeof s.items)[number], hidden: boolean) => { const body = ctx.img(i.image) ? `<img src="${ctx.img(i.image)}" alt="${hidden ? "" : esc(i.name)}" height="40" loading="lazy">` : `<span class="gb-lt-name">${esc(i.name)}</span>`; return `<li>${i.url ? `<a href="${url(i.url)}" rel="noopener"${hidden ? ' tabindex="-1"' : ""}>${body}</a>` : body}</li>`; };
    const list = (hidden: boolean) => `<ul class="gb-lt-list"${hidden ? ' aria-hidden="true"' : ""}>${s.items.map((i) => item(i, hidden)).join("")}</ul>`;
    return wrap("logo-ticker", s, ctx, `${head(s, ctx)}<div class="gb-lt gb-lts-${s.speed}${s.grayscale ? " gb-lt-gray" : ""}"><div class="gb-lt-track">${list(false)}${list(true)}</div></div>`, id);
  },
  css: `.gb-lt{overflow:hidden;mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)}.gb-lt-track{display:flex;width:max-content;animation:gb-lt var(--gb-ltd,36s) linear infinite}.gb-lt:hover .gb-lt-track{animation-play-state:paused}.gb-lts-slow{--gb-ltd:60s}.gb-lts-normal{--gb-ltd:36s}.gb-lts-fast{--gb-ltd:20s}
.gb-lt-list{display:flex;align-items:center;list-style:none;margin:0;padding:0;flex:none}.gb-lt-list li{flex:none;padding:.5rem 2rem}.gb-lt-list img{display:block;height:40px;width:auto;max-width:12rem;object-fit:contain}.gb-lt-gray img{filter:grayscale(1);opacity:.75}.gb-lt-name{font-family:var(--gb-font-h);font-weight:800;font-size:1.3rem;color:var(--gb-muted);white-space:nowrap}.gb-lt-list a{text-decoration:none}
@keyframes gb-lt{to{transform:translateX(-50%)}}[dir=rtl] .gb-lt-track{animation-direction:reverse}@media(prefers-reduced-motion:reduce){.gb-lt-track{animation:none}.gb-lt{overflow-x:auto;mask-image:none}.gb-lt-list[aria-hidden]{display:none}}`,
};

// ---- Photo masonry ----
const MasonrySchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign, columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3), lightbox: z.boolean().default(true), captions: z.boolean().default(false),
  items: z.array(z.object({ image: z.string(), alt: z.string().default(""), caption: z.string().max(120).default("") })).max(30).default([]),
});
export const photoMasonry: SectionDef<typeof MasonrySchema> = {
  type: "photo-masonry", label: "Photo masonry", category: "Media", pages: ["*"], schema: MasonrySchema,
  render(s, ctx, id) {
    const items = s.items.filter((i) => ctx.img(i.image)).map((i) => { const d = ctx.dims(i.image); const img = `<img src="${ctx.img(i.image)}" alt="${esc(i.alt)}" loading="lazy" decoding="async" width="${d?.w ?? 600}" height="${d?.h ?? 400}">`; const cr = ctx.credit(i.image);
      return `<li class="gb-ms-item">${s.lightbox ? `<a class="gb-lb" href="${ctx.img(i.image)}" data-gb-lb${cr ? ` data-credit="${esc(cr)}"` : ""}>${img}</a>` : img}${s.captions && i.caption ? `<p class="gb-ms-cap">${esc(i.caption)}</p>` : ""}${cr ? `<p class="gb-credit">${esc(cr)}</p>` : ""}</li>`; }).join("");
    return wrap("photo-masonry", s, ctx, `${head(s, ctx)}<ul class="gb-ms gb-msc-${s.columns}"${s.lightbox ? " data-gb-lightbox" : ""}>${items || `<li class="gb-muted">Add images in the settings panel.</li>`}</ul>`, id);
  },
  css: `.gb-ms{list-style:none;margin:0;padding:0;column-gap:1rem}.gb-msc-2{column-count:2}.gb-msc-3{column-count:3}.gb-msc-4{column-count:4}.gb-ms-item{break-inside:avoid;margin:0 0 1rem}.gb-ms img{display:block;width:100%;height:auto;border-radius:var(--gb-radius)}.gb-ms-cap{margin:.35rem 0 0;font-size:.85rem;color:var(--gb-muted)}.gb-lb{display:block;cursor:zoom-in}@media(max-width:720px){.gb-msc-3,.gb-msc-4{column-count:2}}@media(max-width:420px){.gb-msc-2,.gb-msc-3,.gb-msc-4{column-count:1}}
${LIGHTBOX_CSS}`,
};

// ---- Horizontal timeline ----
const HTimelineSchema = Common.extend({
  title: z.string().default("Our journey"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ when: z.string().max(24), title: z.string().max(80), text: z.string().max(240).default("") })).min(3).max(12).default([{ when: "2019", title: "The first post", text: "A newsletter to a few friends." }, { when: "2021", title: "Going independent", text: "Moved to our own site." }, { when: "2023", title: "A team of five", text: "Writers, editors and a designer." }, { when: "2026", title: "Ten thousand readers", text: "Still growing, still kind." }]),
});
export const timelineHorizontal: SectionDef<typeof HTimelineSchema> = {
  type: "timeline-horizontal", label: "Timeline (sideways)", category: "Info", pages: ["*"], schema: HTimelineSchema,
  render(s, ctx, id) {
    return wrap("timeline-horizontal", s, ctx, `${head(s, ctx)}<ol class="gb-th" tabindex="0" aria-label="${esc(s.title || ctx.t("Timeline"))}">${s.items.map((i) => `<li class="gb-th-item"><span class="gb-th-when">${esc(i.when)}</span><span class="gb-th-dot" aria-hidden="true"></span><h3 class="gb-th-title">${esc(i.title)}</h3>${i.text ? `<p class="gb-th-text">${esc(i.text)}</p>` : ""}</li>`).join("")}</ol>`, id);
  },
  css: `.gb-th{display:flex;gap:0;list-style:none;margin:0;padding:.5rem 0 1rem;overflow-x:auto;scroll-snap-type:x proximity;scrollbar-width:thin}.gb-th-item{flex:0 0 min(15rem,70vw);scroll-snap-align:start;position:relative;padding:0 1rem;padding-block-start:2.75rem}.gb-th-item::before{content:"";position:absolute;inset-inline:0;inset-block-start:1.95rem;height:2px;background:var(--gb-line)}.gb-th-item:first-child::before{inset-inline-start:1rem}.gb-th-item:last-child::before{inset-inline-end:calc(100% - 1rem)}
.gb-th-when{position:absolute;inset-block-start:0;inset-inline-start:1rem;font-weight:800;font-family:var(--gb-font-h);color:var(--gb-link)}.gb-th-dot{position:absolute;inset-block-start:1.45rem;inset-inline-start:1rem;width:1rem;height:1rem;border-radius:50%;background:var(--gb-brand);border:3px solid var(--gb-bg)}.gb-th-title{margin:.2rem 0 .3rem;font-size:1.05rem}.gb-th-text{margin:0;color:var(--gb-muted);font-size:.95rem}`,
};

export const MORE_EXTRA_SECTIONS = [pricingToggle, stickyCta, codeTabs, apiEndpoints, locations, kpiCards, logoTicker, photoMasonry, timelineHorizontal];
