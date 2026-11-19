import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, iconSvg, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, SecHead, DateStr, tile, TILE_CSS, validDate, faqLd, alignOf, HeadAlign } from "./kit.ts";
import { STRIP_BTN_CSS } from "./blogextras.ts";

const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
const Align = z.enum(["theme", "start", "center"]).default("theme").describe("Where the text sits. theme: as set in Design → Title alignment.");

// ---- Hero with social proof ----
const HeroProofSchema = Common.extend({
  eyebrow: z.string().max(60).default(""), title: z.string().default("The newsletter smart people read"), titleLevel: lvl.default(1), subtitle: z.string().default("One thoughtful email a week. No noise, no ads."),
  primaryLabel: z.string().default("Subscribe free"), primaryUrl: z.string().default("#/portal/signup"), primaryIcon: IconField, primaryIconPos: IconPosField, secondaryLabel: z.string().default(""), secondaryUrl: z.string().default(""),
  proofText: z.string().max(100).default("Joined by 12,000 curious readers"), rating: z.number().min(0).max(5).default(4.9).describe("A star rating under the buttons. 0 hides it."),
  avatars: z.array(z.object({ name: z.string().max(40), image: z.string().default("") })).max(6).default([{ name: "Ana", image: "" }, { name: "Ben", image: "" }, { name: "Chloe", image: "" }, { name: "Dev", image: "" }]),
  align: Align,
});
export const heroProof: SectionDef<typeof HeroProofSchema> = {
  type: "hero-proof", label: "Hero · with social proof", category: "Hero", pages: ["home", "posts", "page"], schema: HeroProofSchema,
  render(s, ctx, id) {
    const btns = [s.primaryLabel && button({ label: s.primaryLabel, url: s.primaryUrl, icon: s.primaryIcon, pos: s.primaryIconPos, extra: 'data-portal="signup"' }), s.secondaryLabel && button({ label: s.secondaryLabel, url: s.secondaryUrl, ghost: true })].filter(Boolean).join("");
    const av = s.avatars.map((a) => `<li>${a.image ? `<img src="${ctx.img(a.image)}" alt="" width="36" height="36" loading="lazy">` : `<span aria-hidden="true">${esc(a.name.slice(0, 1))}</span>`}</li>`).join("");
    const stars = s.rating > 0 ? `<span class="gb-hpr-stars" role="img" aria-label="${s.rating} / 5">${"★".repeat(Math.round(s.rating))}<span class="gb-hpr-off">${"★".repeat(5 - Math.round(s.rating))}</span></span>` : "";
    const proof = av || stars || s.proofText ? `<div class="gb-hpr-proof">${av ? `<ul class="gb-hpr-av" aria-hidden="true">${av}</ul>` : ""}<p class="gb-hpr-text">${stars}<span${F(ctx, "proofText")}>${esc(s.proofText)}</span></p></div>` : "";
    return wrap("hero-proof", s, ctx, `<div class="gb-hpr gb-align-${alignOf(s.align, ctx)}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p><div class="gb-btn-row">${btns}</div>${proof}</div>`, id);
  },
  css: `.gb-hpr{padding-block:1.5rem}.gb-hpr .gb-lead{max-width:40rem}.gb-hpr.gb-align-center .gb-lead{margin-inline:auto}.gb-hpr.gb-align-start .gb-btn-row,.gb-hpr.gb-align-start .gb-hpr-proof{justify-content:flex-start}.gb-hpr .gb-btn-row{justify-content:center}.gb-hpr-proof{display:flex;flex-wrap:wrap;gap:.75rem 1rem;align-items:center;justify-content:center;margin-top:1.75rem}
.gb-hpr-av{display:flex;list-style:none;margin:0;padding:0}.gb-hpr-av li{margin-inline-start:-.6rem}.gb-hpr-av li:first-child{margin-inline-start:0}.gb-hpr-av img,.gb-hpr-av span{display:grid;place-items:center;width:36px;height:36px;border-radius:50%;border:2px solid var(--gb-bg);object-fit:cover;background:var(--gb-brand);color:var(--gb-on-brand);font-size:.85rem;font-weight:700}.gb-hpr-text{margin:0;display:flex;flex-wrap:wrap;gap:.2rem .6rem;align-items:center;color:var(--gb-muted);font-size:.95rem}.gb-hpr-stars{color:var(--gb-text);letter-spacing:.08em}.gb-hpr-off{color:var(--gb-line)}`,
};

// ---- Hero with a sign-up form ----
const HeroFormSchema = Common.extend({
  eyebrow: z.string().max(60).default(""), title: z.string().default("Get the next post first"), titleLevel: lvl.default(1), subtitle: z.string().default("Subscribe and every new post lands in your inbox."),
  placeholder: z.string().default("you@example.com"), buttonLabel: z.string().default("Subscribe"), buttonIcon: IconField, buttonIconPos: IconPosField, note: z.string().max(160).default("Free. Unsubscribe any time."),
  image: z.string().default(""), imageAlt: z.string().default(""), layout: z.enum(["center", "split"]).default("center").describe("center: everything centred. split: words and form on the left, a picture on the right."),
  label: z.string().regex(/^[A-Za-z0-9 _-]{0,40}$/).default("hero-form"),
});
export const heroForm: SectionDef<typeof HeroFormSchema> = {
  type: "hero-form", label: "Hero · with sign-up form", category: "Hero", pages: ["home", "posts", "page"], schema: HeroFormSchema,
  render(s, ctx, id) {
    const k = esc(id ?? "x");
    const form = `<form class="gb-form gb-hf-form" data-members-form="subscribe"${s.label ? ` data-members-label="${esc(s.label)}"` : ""}><label class="gb-sr" for="gb-hf-${k}">Email</label><input id="gb-hf-${k}" data-members-email type="email" required placeholder="${esc(s.placeholder)}" autocomplete="email"><button class="gb-btn" type="submit"><span class="gb-idle">${esc(s.buttonLabel)}</span><span class="gb-busy">…</span></button><p class="gb-ok">${esc(ctx.t("Thanks"))}</p><p class="gb-err" data-members-error></p></form>`;
    const dm = ctx.dims(s.image); const img = s.layout === "split" ? (s.image ? `<img class="gb-hf-img" src="${ctx.img(s.image)}" alt="${esc(s.imageAlt)}" width="${dm?.w ?? 1000}" height="${dm?.h ?? 800}" fetchpriority="high" decoding="async">` : `<div class="gb-hf-img gb-hf-ph" aria-hidden="true"></div>`) : "";
    return wrap("hero-form", s, ctx, `<div class="gb-hf gb-hfl-${s.layout}"><div class="gb-hf-copy">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>${form}${s.note ? `<p class="gb-hf-note gb-meta"${F(ctx, "note")}>${esc(s.note)}</p>` : ""}</div>${img}</div>`, id);
  },
  css: `.gb-hf{padding-block:1.5rem}.gb-hfl-center{text-align:center}.gb-hfl-center .gb-lead{margin-inline:auto}.gb-hf-form{margin-top:1.5rem}.gb-hfl-center .gb-hf-form{margin-inline:auto}.gb-hf-note{margin:.7rem 0 0}.gb-hfl-split{display:grid;grid-template-columns:1.1fr 1fr;gap:3rem;align-items:center;text-align:start}.gb-hfl-split .gb-lead{margin-inline:0}.gb-hfl-split .gb-hf-form{margin-inline:0}
.gb-hf-img{display:block;width:100%;height:auto;aspect-ratio:5/4;object-fit:cover;border-radius:calc(var(--gb-radius)*1.5);box-shadow:var(--gb-shadow)}.gb-hf-ph{background:linear-gradient(135deg,var(--gb-surface),var(--gb-line))}.gb-hf-copy{min-width:0}@media(max-width:800px){.gb-hfl-split{grid-template-columns:1fr;gap:1.75rem}}`,
};

// ---- Promo code ----
const PromoSchema = Common.extend({
  title: z.string().default("Take 20% off your first order"), titleLevel: lvl.default(2), text: z.string().default("Use this code at checkout."), code: z.string().max(40).default("WELCOME20"), copyLabel: z.string().default("Copy code"),
  expiry: z.string().max(80).default("").describe("When it ends, like “Ends 31 December”."), buttonLabel: z.string().default(""), buttonUrl: z.string().default(""), fineprint: z.string().max(200).default(""),
});
export const promoCode: SectionDef<typeof PromoSchema> = {
  type: "promo-code", label: "Promo code", category: "Commerce", pages: ["*"], schema: PromoSchema,
  render(s, ctx, id) {
    return wrap("promo-code", s, ctx, `<div class="gb-pr"><div class="gb-pr-copy"><h${s.titleLevel} class="gb-pr-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${s.expiry ? `<p class="gb-pr-exp gb-meta">${esc(s.expiry)}</p>` : ""}</div><div class="gb-pr-box"><code class="gb-pr-code"${F(ctx, "code")}>${esc(s.code)}</code><button type="button" class="gb-btn gb-pr-copy-btn" data-gb-copy="${esc(s.code)}" data-done="${esc(ctx.t("Copied"))}">${esc(s.copyLabel)}</button>${s.buttonLabel ? button({ label: s.buttonLabel, url: s.buttonUrl, ghost: true }) : ""}</div>${s.fineprint ? `<p class="gb-pr-fine gb-meta">${esc(s.fineprint)}</p>` : ""}</div>`, id);
  },
  css: `.gb-pr{display:grid;grid-template-columns:1fr auto;gap:1.25rem 2rem;align-items:center;max-width:52rem;margin-inline:auto;padding:1.5rem 1.75rem;border:2px dashed var(--gb-brand);border-radius:calc(var(--gb-radius)*1.5);background:color-mix(in srgb,var(--gb-brand) 7%,var(--gb-bg))}.gb-pr-copy p{margin:.25rem 0 0}.gb-pr-title{margin:0}.gb-pr-exp{margin-top:.5rem!important}
.gb-pr-box{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center}.gb-pr-code{padding:.55rem 1rem;border-radius:var(--gb-radius);background:var(--gb-bg);border:1px solid var(--gb-line);font-size:1.2rem;font-weight:800;letter-spacing:.1em;color:var(--gb-text)}.gb-pr-copy-btn{cursor:pointer}.gb-pr-fine{grid-column:1/-1;margin:0}@media(max-width:720px){.gb-pr{grid-template-columns:1fr}}`,
};

// ---- Leaderboard ----
const BoardSchema = Common.extend({
  ...SecHead, title: z.string().default("Top contributors"), titleLevel: lvl.default(2), unit: z.string().max(16).default("pts"), showMedals: z.boolean().default(true),
  items: z.array(z.object({ name: z.string().max(60), score: z.number().min(0).max(1_000_000_000), note: z.string().max(60).default(""), avatar: z.string().default("") })).min(2).max(15)
    .default([{ name: "Ana Torres", score: 1280, note: "Editor", avatar: "" }, { name: "Ben Okafor", score: 940, note: "", avatar: "" }, { name: "Chloe Martin", score: 815, note: "New this month", avatar: "" }, { name: "Dev Patel", score: 602, note: "", avatar: "" }]),
});
export const leaderboard: SectionDef<typeof BoardSchema> = {
  type: "leaderboard", label: "Leaderboard", category: "Community", pages: ["*"], schema: BoardSchema,
  render(s, ctx, id) {
    const sorted = [...s.items].sort((a, b) => b.score - a.score);
    const rows = sorted.map((i, n) => `<li class="gb-lbd-row${s.showMedals && n < 3 ? ` gb-lbd-top gb-lbd-${n + 1}` : ""}"><span class="gb-lbd-rank" aria-label="${n + 1}">${n + 1}</span>${i.avatar ? `<img class="gb-lbd-av" src="${ctx.img(i.avatar)}" alt="" width="40" height="40" loading="lazy">` : `<span class="gb-lbd-av gb-lbd-ini" aria-hidden="true">${esc(i.name.slice(0, 1))}</span>`}<span class="gb-lbd-who"><b>${esc(i.name)}</b>${i.note ? `<span class="gb-muted">${esc(i.note)}</span>` : ""}</span><span class="gb-lbd-score">${esc(i.score.toLocaleString("en-US"))}<small> ${esc(s.unit)}</small></span></li>`).join("");
    return wrap("leaderboard", s, ctx, `${head(s, ctx)}<ol class="gb-lbd">${rows}</ol>`, id);
  },
  css: `.gb-lbd{list-style:none;margin:0 auto;padding:0;max-width:40rem;display:grid;gap:.5rem}.gb-lbd-row{display:grid;grid-template-columns:2rem 40px 1fr auto;gap:.9rem;align-items:center;padding:.65rem 1rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-lbd-rank{font-weight:800;text-align:center;color:var(--gb-muted)}
.gb-lbd-av{width:40px;height:40px;border-radius:50%;object-fit:cover}.gb-lbd-ini{display:grid;place-items:center;background:var(--gb-brand);color:var(--gb-on-brand);font-weight:700}.gb-lbd-who{display:flex;flex-direction:column;min-width:0}.gb-lbd-who .gb-muted{font-size:.85rem}.gb-lbd-score{font-weight:800;font-variant-numeric:tabular-nums}.gb-lbd-score small{font-weight:500;color:var(--gb-muted)}
.gb-lbd-top .gb-lbd-rank{color:#111;border-radius:50%;width:2rem;height:2rem;display:grid;place-items:center}.gb-lbd-1 .gb-lbd-rank{background:#f5c542}.gb-lbd-2 .gb-lbd-rank{background:#cbd5e1}.gb-lbd-3 .gb-lbd-rank{background:#e0a77a}.gb-lbd-1{border-color:#f5c542}`,
};

// ---- Add to calendar ----
const AddCalSchema = Common.extend({
  title: z.string().default("Book club: autumn meeting"), titleLevel: lvl.default(2), date: DateStr.default("2027-10-14"), startTime: z.string().regex(/^(\d{1,2}:\d{2})?$/).default("19:00"), endTime: z.string().regex(/^(\d{1,2}:\d{2})?$/).default("21:00"),
  place: z.string().max(160).default("The Old Mill, Main Street"), text: z.string().max(400).default("Bring a book you loved this year."), label: z.string().default("Add to your calendar"),
});
const compact = (d: string, t: string) => `${d.replace(/-/g, "")}T${(t || "00:00").padStart(5, "0").replace(":", "")}00`;
export const addToCalendar: SectionDef<typeof AddCalSchema> = {
  type: "add-to-calendar", label: "Add to calendar", category: "Events", pages: ["*"], schema: AddCalSchema,
  render(s, ctx, id) {
    const ok = validDate(s.date); const when = ok ? [new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date(`${s.date}T00:00:00Z`)), s.startTime && s.endTime ? `${s.startTime}–${s.endTime}` : s.startTime].filter(Boolean).join(" · ") : s.date;
    const st = compact(s.date, s.startTime), en = compact(s.date, s.endTime || s.startTime || "23:59");
    const q = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
    const google = `https://calendar.google.com/calendar/render?${q({ action: "TEMPLATE", text: s.title, dates: `${st}/${en}`, details: s.text, location: s.place })}`;
    const outlook = `https://outlook.live.com/calendar/0/deeplink/compose?${q({ path: "/calendar/action/compose", rru: "addevent", subject: s.title, startdt: `${s.date}T${(s.startTime || "00:00").padStart(5, "0")}:00`, enddt: `${s.date}T${(s.endTime || s.startTime || "23:59").padStart(5, "0")}:00`, body: s.text, location: s.place })}`;
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ghostbuilder//EN", "BEGIN:VEVENT", `UID:${st}-${s.title.length}@ghostbuilder`, `DTSTAMP:${st}`, `DTSTART:${st}`, `DTEND:${en}`, `SUMMARY:${s.title.replace(/[,;\n]/g, " ")}`, `LOCATION:${s.place.replace(/[,;\n]/g, " ")}`, `DESCRIPTION:${s.text.replace(/[,;\n]/g, " ")}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const icsHref = `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
    return wrap("add-to-calendar", s, ctx, `<div class="gb-ac">${ok ? tile(s.date) : ""}<div class="gb-ac-body"><h${s.titleLevel} class="gb-ac-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p class="gb-meta">${esc(when)}${s.place ? ` · ${esc(s.place)}` : ""}</p>${s.text ? `<p${F(ctx, "text")}>${esc(s.text)}</p>` : ""}<p class="gb-ac-label gb-muted">${esc(s.label)}</p><p class="gb-ac-btns"><a class="gb-btn gb-btn-ghost" href="${esc(google)}" rel="noopener" target="_blank">Google</a><a class="gb-btn gb-btn-ghost" href="${esc(outlook)}" rel="noopener" target="_blank">Outlook</a><a class="gb-btn gb-btn-ghost" href="${icsHref}" download="event.ics">Apple / .ics</a></p></div></div>`, id);
  },
  css: `${TILE_CSS}.gb-ac{display:flex;gap:1.5rem;align-items:flex-start;max-width:48rem;margin-inline:auto;padding:1.5rem;border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-surface)}.gb-ac-body{min-width:0;flex:1}.gb-ac-title{margin:0}.gb-ac .gb-meta{margin:.25rem 0 .6rem}.gb-ac-label{margin:.9rem 0 .4rem!important;font-size:.85rem}.gb-ac-btns{display:flex;flex-wrap:wrap;gap:.5rem;margin:0}@media(max-width:560px){.gb-ac{flex-direction:column}}`,
};

// ---- Image carousel ----
const ImgCarSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign, ratio: z.enum(["wide", "standard", "square"]).default("wide"), captions: z.boolean().default(true),
  items: z.array(z.object({ image: z.string().default(""), alt: z.string().default(""), caption: z.string().max(140).default("") })).max(20).default([]),
});
export const imageCarousel: SectionDef<typeof ImgCarSchema> = {
  type: "image-carousel", label: "Image carousel", category: "Media", pages: ["*"], schema: ImgCarSchema,
  render(s, ctx, id) {
    const list = s.items.filter((i) => ctx.img(i.image));
    const slide = (i: (typeof list)[number]) => { const d = ctx.dims(i.image); return `<li class="gb-icr-slide" role="group" aria-roledescription="slide"><img src="${ctx.img(i.image)}" alt="${esc(i.alt)}" width="${d?.w ?? 1200}" height="${d?.h ?? 675}" loading="lazy" decoding="async">${s.captions && i.caption ? `<p class="gb-icr-cap">${esc(i.caption)}</p>` : ""}</li>`; };
    const ph = ctx.preview ? [1, 2, 3].map(() => `<li class="gb-icr-slide" role="group" aria-roledescription="slide"><span class="gb-icr-ph" aria-hidden="true"></span></li>`).join("") : "";
    return wrap("image-carousel", s, ctx, `${head(s, ctx)}<div class="gb-icr gb-icrr-${s.ratio}" data-gb-strip data-prev="${esc(ctx.t("Previous"))}" data-next="${esc(ctx.t("Next"))}"><ul class="gb-icr-track" data-gb-track tabindex="0" aria-label="${esc(s.title || ctx.t("Images"))}">${list.map(slide).join("") || ph}</ul></div>${list.length === 0 && ctx.preview ? `<p class="gb-muted gb-align-center">Add images in the settings panel.</p>` : ""}`, id);
  },
  css: `.gb-icr{position:relative;max-width:60rem;margin-inline:auto}.gb-icr-track{display:flex;list-style:none;margin:0;padding:0;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;border-radius:var(--gb-radius)}.gb-icr-track::-webkit-scrollbar{display:none}.gb-icr-slide{flex:0 0 100%;scroll-snap-align:start;position:relative}
.gb-icr-slide img,.gb-icr-ph{display:block;width:100%;object-fit:cover}.gb-icrr-wide img,.gb-icrr-wide .gb-icr-ph{aspect-ratio:16/9}.gb-icrr-standard img,.gb-icrr-standard .gb-icr-ph{aspect-ratio:3/2}.gb-icrr-square img,.gb-icrr-square .gb-icr-ph{aspect-ratio:1/1}.gb-icr-ph{background:linear-gradient(135deg,var(--gb-surface),var(--gb-line))}
.gb-icr-cap{position:absolute;inset-inline:0;inset-block-end:0;margin:0;padding:1.5rem 1rem .75rem;color:#fff;font-size:.95rem;background:linear-gradient(transparent,rgba(0,0,0,.7))}${STRIP_BTN_CSS}.gb-icr .gb-ps-btn{inset-block-start:calc(50% - 1.25rem)}@media(max-width:720px){.gb-icr .gb-ps-btn{display:grid;place-items:center}}`,
};

// ---- Specification table ----
const SpecSchema = Common.extend({
  ...SecHead, title: z.string().default("Specifications"), titleLevel: lvl.default(2), zebra: z.boolean().default(true),
  groups: z.array(z.object({ name: z.string().max(60).default(""), rows: z.string().max(1200).default("Label | Value") })).min(1).max(8)
    .default([{ name: "Size", rows: "Width | 24 cm\nHeight | 18 cm\nWeight | 450 g" }, { name: "Materials", rows: "Cover | Recycled card\nPaper | 120 gsm, uncoated" }]),
});
export const specTable: SectionDef<typeof SpecSchema> = {
  type: "spec-table", label: "Specifications", category: "Docs", pages: ["*"], schema: SpecSchema,
  render(s, ctx, id) {
    const grp = s.groups.map((g) => `<div class="gb-sp-group">${g.name ? `<h3 class="gb-sp-name">${esc(g.name)}</h3>` : ""}<dl class="gb-sp-list">${lines(g.rows).map((r) => { const [k, ...v] = r.split("|"); return `<div class="gb-sp-row"><dt>${esc(k.trim())}</dt><dd>${esc(v.join("|").trim())}</dd></div>`; }).join("")}</dl></div>`).join("");
    return wrap("spec-table", s, ctx, `${head(s, ctx)}<div class="gb-sp${s.zebra ? " gb-sp-zebra" : ""}">${grp}</div>`, id);
  },
  css: `.gb-sp{max-width:48rem;margin-inline:auto;display:grid;gap:1.5rem}.gb-sp-group{min-width:0}.gb-sp-name{margin:0 0 .4rem;font-size:1rem;text-transform:uppercase;letter-spacing:.06em;color:var(--gb-muted)}.gb-sp-list{margin:0;border:1px solid var(--gb-line);border-radius:var(--gb-radius);overflow:hidden}.gb-sp-row{display:grid;grid-template-columns:minmax(7rem,35%) 1fr;gap:1rem;padding:.65rem 1rem;border-bottom:1px solid var(--gb-line)}.gb-sp-row:last-child{border-bottom:0}.gb-sp-row dt{font-weight:600}.gb-sp-row dd{margin:0;color:var(--gb-muted)}.gb-sp-zebra .gb-sp-row:nth-child(even){background:var(--gb-surface)}@media(max-width:560px){.gb-sp-row{grid-template-columns:1fr;gap:.1rem}}`,
};

// ---- Feature strip ----
const StripFSchema = Common.extend({
  style: z.enum(["plain", "boxed"]).default("plain"), align: Align,
  items: z.array(z.object({ markIcon: IconField, text: z.string().max(60) })).min(2).max(6).default([{ markIcon: "truck", text: "Free delivery over $40" }, { markIcon: "shield-check", text: "30-day money-back guarantee" }, { markIcon: "smile", text: "Rated 4.9 by readers" }]),
});
export const featureStrip: SectionDef<typeof StripFSchema> = {
  type: "feature-strip", label: "Feature strip", category: "Features", pages: ["*"], schema: StripFSchema,
  render(s, ctx, id) {
    return wrap("feature-strip", s, ctx, `<ul class="gb-fs gb-fss-${s.style} gb-align-${alignOf(s.align, ctx)}">${s.items.map((i) => `<li class="gb-fs-item">${i.markIcon ? `<span class="gb-fs-ico" aria-hidden="true">${iconSvg(i.markIcon)}</span>` : ""}<span>${esc(i.text)}</span></li>`).join("")}</ul>`, id);
  },
  css: `.gb-fs{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:1rem 2.5rem;justify-content:center}.gb-fs.gb-align-start{justify-content:flex-start}.gb-fs-item{display:inline-flex;align-items:center;gap:.6rem;font-weight:600}.gb-fs-ico{display:inline-grid;place-items:center;width:2.2rem;height:2.2rem;border-radius:50%;background:color-mix(in srgb,var(--gb-brand) 14%,transparent);color:var(--gb-link)}.gb-fs-ico svg{width:1.15rem;height:1.15rem}
.gb-fss-boxed{gap:.75rem}.gb-fss-boxed .gb-fs-item{padding:.6rem 1.1rem;border:1px solid var(--gb-line);border-radius:99px;background:var(--gb-surface)}.gb-fss-plain{--gb-fss:plain}`,
};

// ---- FAQ with a contact column ----
const FaqSplitSchema = Common.extend({
  eyebrow: z.string().max(60).default(""), title: z.string().default("Frequently asked questions"), titleLevel: lvl.default(2), text: z.string().default("Can't find what you're looking for? We're happy to help."),
  buttonLabel: z.string().default("Contact us"), buttonUrl: z.string().default("/contact/"), buttonIcon: IconField, buttonIconPos: IconPosField, openFirst: z.boolean().default(false),
  items: z.array(z.object({ q: z.string(), a: z.string() })).min(1).max(20).default([{ q: "How do I subscribe?", a: "Click Subscribe and enter your email address." }, { q: "Is it free?", a: "Yes. A free membership gets you every public post." }, { q: "Can I cancel any time?", a: "Always. One click in your account page." }]),
});
export const faqSplit: SectionDef<typeof FaqSplitSchema> = {
  type: "faq-split", label: "FAQ with contact column", category: "Info", pages: ["*"], schema: FaqSplitSchema,
  render(s, ctx, id) {
    const items = s.items.map((i, n) => `<details class="gb-faq-item"${s.openFirst && n === 0 ? " open" : ""}><summary>${esc(i.q)}</summary><p>${esc(i.a)}</p></details>`).join("");
    const ld = ctx.design.seo.faqSchema ? faqLd(s.items) : "";
    return wrap("faq-split", s, ctx, `<div class="gb-fqs"><div class="gb-fqs-side">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-fqs-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-muted"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${s.buttonLabel ? `<p>${button({ label: s.buttonLabel, url: s.buttonUrl, icon: s.buttonIcon, pos: s.buttonIconPos })}</p>` : ""}</div><div class="gb-fqs-list">${items}</div></div>${ld}`, id);
  },
  css: `.gb-fqs{display:grid;grid-template-columns:1fr 1.7fr;gap:3rem;align-items:start}.gb-fqs-title{margin:0 0 .6rem}.gb-fqs-side{position:sticky;inset-block-start:5rem}.gb-fqs-list .gb-faq-item{border-bottom:1px solid var(--gb-line);padding:1rem 0}.gb-fqs-list .gb-faq-item:first-child{padding-block-start:0}.gb-fqs-list .gb-faq-item summary{cursor:pointer;font-weight:600;list-style:none;display:flex;justify-content:space-between;gap:1rem;align-items:center}.gb-fqs-list .gb-faq-item summary::-webkit-details-marker{display:none}.gb-fqs-list .gb-faq-item summary::after{content:"+";flex:none;font-size:1.4rem;line-height:1;color:var(--gb-muted);transition:transform .15s}.gb-fqs-list .gb-faq-item[open] summary::after{transform:rotate(45deg)}.gb-fqs-list .gb-faq-item p{color:var(--gb-muted);margin:.75rem 0 0}@media(max-width:800px){.gb-fqs{grid-template-columns:1fr;gap:1.5rem}.gb-fqs-side{position:static}}`,
};

export const MORE_EXTRA2_SECTIONS = [heroProof, heroForm, promoCode, leaderboard, addToCalendar, imageCarousel, specTable, featureStrip, faqSplit];
