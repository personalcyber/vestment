import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, iconSvg, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, SecHead, FeaturedOnly, TagFilter, AuthorFilter, responsiveSrc, alignOf } from "./kit.ts";
import { get } from "./blogextras.ts";

// Ten playful sections: a typing headline, flip cards, a receipt, a boarding pass, a chat thread, progress rings, expanding panels,
// words that light up as you scroll, a terminal that types, and a film strip of posts. Motion switches off for visitors who ask for less,
// and every one shows its full content when scripts do not run.
const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
const BTN = { primaryLabel: z.string().default("Subscribe free"), primaryUrl: z.string().default("#/portal/signup"), primaryIcon: IconField, primaryIconPos: IconPosField, secondaryLabel: z.string().default(""), secondaryUrl: z.string().default("") };
const btns = (s: any) => [s.primaryLabel && button({ label: s.primaryLabel, url: s.primaryUrl, icon: s.primaryIcon, pos: s.primaryIconPos, extra: 'data-portal="signup"' }), s.secondaryLabel && button({ label: s.secondaryLabel, url: s.secondaryUrl, ghost: true })].filter(Boolean).join("");

// ---- Hero whose headline types its own ending ----
const TypeSchema = Common.extend({
  eyebrow: z.string().max(60).default(""), lead: z.string().max(80).default("We write about"), titleLevel: lvl.default(1),
  words: z.string().max(400).default("stories\nrecipes\nsmall ideas\nbig questions").describe("One word or phrase per line. The headline types each one, then deletes it."),
  tail: z.string().max(10).default("."), subtitle: z.string().default("A calm publication for curious people."), ...BTN,
  speed: z.enum(["slow", "normal", "fast"]).default("normal"), align: z.enum(["theme", "center", "start"]).default("theme"),
});
export const heroTypewriter: SectionDef<typeof TypeSchema> = {
  type: "hero-typewriter", label: "Hero · typewriter headline", category: "Hero", pages: ["home", "posts", "page"], schema: TypeSchema,
  render(s, ctx, id) {
    const ws = lines(s.words).map((w) => w.replace(/\|/g, " ")).slice(0, 8); const first = ws[0] ?? "";
    const h = `<h${s.titleLevel} class="gb-tyh-title"><span class="gb-sr">${esc(s.lead)} ${esc(ws.join(", "))}${esc(s.tail)}</span><span aria-hidden="true"><span class="gb-tyh-lead"${F(ctx, "lead")}>${esc(s.lead)}</span> <span class="gb-tyh-word" data-gb-type="${esc(ws.join("|"))}" data-speed="${s.speed}">${esc(first)}</span><span class="gb-tyh-caret"></span>${esc(s.tail)}</span></h${s.titleLevel}>`;
    return wrap("hero-typewriter", s, ctx, `<div class="gb-tyh gb-align-${alignOf(s.align, ctx)}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}${h}${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}<div class="gb-btn-row">${btns(s)}</div></div>`, id);
  },
  css: `.gb-tyh{padding-block:1.5rem}.gb-tyh-title{margin:.4rem 0 1rem;font-family:var(--gb-font-h);font-size:clamp(2.2rem,7vw,5.2rem);line-height:1.05;letter-spacing:-.03em;font-weight:900;min-block-size:1.15em;text-wrap:balance}
.gb-tyh-lead{color:var(--gb-text)}.gb-tyh-word{color:var(--gb-link);white-space:normal}.gb-tyh-caret{display:inline-block;inline-size:.07em;block-size:.95em;margin-inline:.06em .02em;vertical-align:-.1em;background:currentColor;animation:gb-tyh 1s steps(1) infinite}@keyframes gb-tyh{50%{opacity:0}}
.gb-tyh .gb-lead{max-width:36rem}.gb-tyh.gb-align-center .gb-lead{margin-inline:auto}.gb-tyh.gb-align-center .gb-btn-row{justify-content:center}.gb-tyh .gb-btn-row{margin-top:1.5rem}.gb-tyh.gb-align-start .gb-lead{margin-inline:0}
@media(max-width:720px){.gb-tyh-title{min-block-size:2.3em}}@media(prefers-reduced-motion:reduce){.gb-tyh-caret{animation:none}}`,
};

// ---- Cards that flip over ----
const FlipSchema = Common.extend({
  ...SecHead, title: z.string().default("Flip to find out"), titleLevel: lvl.default(2),
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3), height: z.enum(["small", "normal", "tall"]).default("normal"),
  items: z.array(z.object({ markIcon: IconField, icon: z.string().max(4).default("").describe("A letter or emoji, used only when no icon is picked."), title: z.string(), text: z.string().default(""), linkLabel: z.string().default(""), link: z.string().default("") })).min(1).max(8)
    .default([{ markIcon: "zap", icon: "", title: "Why weekly?", text: "One good issue beats seven rushed ones. We publish on Fridays.", linkLabel: "", link: "" }, { markIcon: "lock", icon: "", title: "Who owns it?", text: "You do. Export your subscriber list any time.", linkLabel: "", link: "" }, { markIcon: "mail", icon: "", title: "How much?", text: "Free to read. Members back the work and get the archive.", linkLabel: "See plans", link: "/#/portal/signup" }]),
});
export const flipCards: SectionDef<typeof FlipSchema> = {
  type: "flip-cards", label: "Flip cards", category: "Features", pages: ["*"], schema: FlipSchema,
  render(s, ctx, id) {
    const li = s.items.map((i) => { const g = i.markIcon ? iconSvg(i.markIcon) : i.icon ? esc(i.icon) : ""; const a = i.linkLabel && i.link ? `<a class="gb-flp-a" href="${esc(url(i.link))}">${esc(i.linkLabel)}</a>` : ""; return `<li class="gb-flp-item" tabindex="0"><div class="gb-flp-in"><div class="gb-flp-face gb-flp-front">${g ? `<span class="gb-flp-ico" aria-hidden="true">${g}</span>` : ""}<h3 class="gb-flp-title">${esc(i.title)}</h3><span class="gb-flp-hint" aria-hidden="true">↻</span></div><div class="gb-flp-face gb-flp-back"><p class="gb-flp-text">${esc(i.text)}</p>${a}</div></div></li>`; }).join("");
    return wrap("flip-cards", s, ctx, `${head(s, ctx)}<ul class="gb-flp gb-flpc-${s.columns} gb-flph-${s.height}">${li}</ul>`, id);
  },
  css: `.gb-flp{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr));--gb-flh:15rem}.gb-flpc-2{grid-template-columns:repeat(auto-fill,minmax(min(100%,22rem),1fr))}.gb-flpc-3{grid-template-columns:repeat(auto-fill,minmax(min(100%,16rem),1fr))}.gb-flpc-4{grid-template-columns:repeat(auto-fill,minmax(min(100%,12rem),1fr))}
.gb-flph-small{--gb-flh:11.5rem}.gb-flph-normal{--gb-flh:15rem}.gb-flph-tall{--gb-flh:19rem}.gb-flp-item{perspective:1100px;min-width:0;outline-offset:4px;border-radius:var(--gb-radius)}.gb-flp-in{position:relative;min-block-size:var(--gb-flh);block-size:100%;transform-style:preserve-3d;transition:transform .6s cubic-bezier(.2,.8,.2,1)}
.gb-flp-item:hover .gb-flp-in,.gb-flp-item:focus-within .gb-flp-in,.gb-flp-item.is-flipped .gb-flp-in{transform:rotateY(180deg)}
.gb-flp-face{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.7rem;padding:1.5rem;text-align:center;border-radius:var(--gb-radius);backface-visibility:hidden;-webkit-backface-visibility:hidden;box-shadow:var(--gb-shadow)}
.gb-flp-front{background:var(--gb-surface);border:1px solid var(--gb-line)}.gb-flp-back{background:var(--gb-brand);color:var(--gb-on-brand);transform:rotateY(180deg);visibility:hidden;transition:visibility 0s .3s}.gb-flp-item:hover .gb-flp-back,.gb-flp-item:focus-within .gb-flp-back,.gb-flp-item.is-flipped .gb-flp-back{visibility:visible;transition-delay:0s}
.gb-flp-ico{display:grid;place-items:center;font-size:2rem;color:var(--gb-link)}.gb-flp-ico .gb-ico{width:2.2rem;height:2.2rem}.gb-flp-title{margin:0;font-size:1.25rem}.gb-flp-hint{position:absolute;inset-block-end:.7rem;inset-inline-end:.9rem;font-size:1rem;color:var(--gb-muted)}.gb-flp-text{margin:0;color:inherit;font-size:1.05rem}.gb-flp-a{color:inherit;font-weight:700;text-decoration:underline}
@media(prefers-reduced-motion:reduce){.gb-flp-in{transition:none}.gb-flp-back{transition:none}}`,
};

// ---- A till receipt ----
const num = (p: string) => { if (/^\s*free\s*$/i.test(p)) return 0; const m = p.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/); return m ? parseFloat(m[0]) : NaN; };
const ReceiptSchema = Common.extend({
  ...SecHead, title: z.string().default(""), titleLevel: lvl.default(2),
  shop: z.string().max(60).default("The Friday Letter"), line: z.string().max(80).default("Membership · order no. 0042"),
  items: z.string().max(800).default("Weekly essay | Free\nMembers-only archive | $5\nMonthly deep dive | $3\nMeetups, twice a year | $0").describe("One line per item: name | price. Prices that are numbers are added up."),
  totalLabel: z.string().max(30).default("Total per month"), total: z.string().max(30).default("").describe("Leave empty to add the prices up."),
  note: z.string().max(120).default("Thank you for reading. See you Friday!"), barcode: z.boolean().default(true), tilt: z.boolean().default(true).describe("Tip the slip a little, like it was just torn off."),
  buttonLabel: z.string().default("Join now"), buttonUrl: z.string().default("#/portal/signup"),
});
export const receipt: SectionDef<typeof ReceiptSchema> = {
  type: "receipt", label: "Receipt", category: "Pricing", pages: ["*"], schema: ReceiptSchema,
  render(s, ctx, id) {
    const rows = lines(s.items).map((l) => { const [n, ...p] = l.split("|"); return { n: n.trim(), p: p.join("|").trim() }; }).slice(0, 14);
    let total = s.total.trim();
    if (!total && rows.length) { const vals = rows.map((r) => num(r.p)); if (vals.every((v) => !Number.isNaN(v))) { const sum = vals.reduce((a, b) => a + b, 0); const sym = (rows.find((r) => /^[^\d\sA-Za-z-]+/.test(r.p))?.p.match(/^[^\d\sA-Za-z-]+/)?.[0]) ?? ""; const dec = rows.some((r) => /\.\d/.test(r.p)); total = `${sym}${dec ? sum.toFixed(2) : String(Math.round(sum))}`; } }
    const li = rows.map((r) => `<li><span class="gb-rcp-n">${esc(r.n)}</span><i class="gb-rcp-dots" aria-hidden="true"></i><b class="gb-rcp-p">${esc(r.p)}</b></li>`).join("");
    const slip = `<div class="gb-rcp${s.tilt ? " gb-rcp-tilt" : ""}"><p class="gb-rcp-shop">${esc(s.shop)}</p>${s.line ? `<p class="gb-rcp-line">${esc(s.line)}</p>` : ""}<hr class="gb-rcp-rule"><ul class="gb-rcp-items">${li}</ul><hr class="gb-rcp-rule">${total ? `<p class="gb-rcp-total"><span>${esc(s.totalLabel)}</span><b>${esc(total)}</b></p>` : ""}${s.note ? `<p class="gb-rcp-note">${esc(s.note)}</p>` : ""}${s.barcode ? `<div class="gb-rcp-bar" aria-hidden="true"></div>` : ""}</div>`;
    return wrap("receipt", s, ctx, `${head(s, ctx)}<div class="gb-rcp-wrap">${slip}${s.buttonLabel ? `<p class="gb-rcp-cta">${button({ label: s.buttonLabel, url: s.buttonUrl, extra: 'data-portal="signup"' })}</p>` : ""}</div>`, id);
  },
  css: `.gb-rcp-wrap{display:flex;flex-direction:column;align-items:center;gap:1.5rem;padding-block:14px}
.gb-rcp{--paper:#fffef8;--ink:#1b1b1b;position:relative;inline-size:min(100%,22rem);padding:1.5rem 1.4rem;background:var(--paper);color:var(--ink);font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:.92rem;line-height:1.5;filter:drop-shadow(0 8px 12px rgba(0,0,0,.2))}
.gb-rcp-tilt{transform:rotate(-1.6deg)}.gb-rcp::before,.gb-rcp::after{content:"";position:absolute;inset-inline:0;block-size:10px;background:var(--paper)}.gb-rcp::before{inset-block-end:100%;-webkit-mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 90deg,#0000 91deg) 50%/14px 100%;mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 90deg,#0000 91deg) 50%/14px 100%}.gb-rcp::after{inset-block-start:100%;-webkit-mask:conic-gradient(from 135deg at top,#0000,#000 1deg 90deg,#0000 91deg) 50%/14px 100%;mask:conic-gradient(from 135deg at top,#0000,#000 1deg 90deg,#0000 91deg) 50%/14px 100%}
.gb-rcp-shop{margin:0;text-align:center;font-weight:800;font-size:1.15rem;letter-spacing:.08em;text-transform:uppercase}.gb-rcp-line{margin:.15rem 0 0;text-align:center;color:#555;font-size:.8rem}.gb-rcp-rule{border:0;border-block-start:2px dashed #999;margin:.9rem 0}
.gb-rcp-items{list-style:none;margin:0;padding:0;display:grid;gap:.35rem}.gb-rcp-items li{display:flex;align-items:baseline;gap:.4rem}.gb-rcp-n{flex:0 1 auto}.gb-rcp-dots{flex:1;min-inline-size:1rem;border-block-end:2px dotted #999;transform:translateY(-.2em)}.gb-rcp-p{flex:none}
.gb-rcp-total{display:flex;justify-content:space-between;margin:0;font-size:1.2rem;font-weight:800;text-transform:uppercase}.gb-rcp-note{margin:1rem 0 0;text-align:center;font-size:.82rem}.gb-rcp-bar{block-size:2.6rem;margin-block-start:1rem;background:repeating-linear-gradient(90deg,#1b1b1b 0 2px,transparent 2px 4px,#1b1b1b 4px 5px,transparent 5px 9px,#1b1b1b 9px 12px,transparent 12px 14px,#1b1b1b 14px 15px,transparent 15px 18px)}.gb-rcp-cta{margin:0}`,
};

// ---- A boarding pass ----
const PassSchema = Common.extend({
  ...SecHead, title: z.string().default(""), titleLevel: lvl.default(2),
  airline: z.string().max(40).default("Friday Air"), label: z.string().max(30).default("Boarding pass"),
  fromCode: z.string().max(4).default("MON"), fromCity: z.string().max(30).default("Monday blues"), toCode: z.string().max(4).default("FRI"), toCity: z.string().max(30).default("Friday inbox"),
  passenger: z.string().max(40).default("Dear reader"),
  details: z.array(z.object({ label: z.string().max(20), value: z.string().max(30) })).max(4).default([{ label: "Date", value: "Every Fri" }, { label: "Gate", value: "7A" }, { label: "Seat", value: "12C" }, { label: "Class", value: "Free" }]),
  stubTitle: z.string().max(30).default("Admit one"), barcode: z.boolean().default(true), buttonLabel: z.string().default("Reserve a seat"), buttonUrl: z.string().default("#/portal/signup"),
});
const PLANE = `<svg class="gb-bpa-plane" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>`;
export const boardingPass: SectionDef<typeof PassSchema> = {
  type: "boarding-pass", label: "Boarding pass", category: "Events", pages: ["*"], schema: PassSchema,
  render(s, ctx, id) {
    const dl = s.details.map((d) => `<div><dt>${esc(d.label)}</dt><dd>${esc(d.value)}</dd></div>`).join("");
    const pass = `<article class="gb-bpa"><div class="gb-bpa-main"><header class="gb-bpa-top"><b class="gb-bpa-air">${esc(s.airline)}</b><span class="gb-bpa-lab">${esc(s.label)}</span></header><div class="gb-bpa-route"><div><b class="gb-bpa-code">${esc(s.fromCode)}</b><span class="gb-bpa-city">${esc(s.fromCity)}</span></div>${PLANE}<div class="gb-bpa-to"><b class="gb-bpa-code">${esc(s.toCode)}</b><span class="gb-bpa-city">${esc(s.toCity)}</span></div></div>${dl ? `<dl class="gb-bpa-details">${dl}</dl>` : ""}${s.passenger ? `<p class="gb-bpa-pax"><span>Passenger</span><b>${esc(s.passenger)}</b></p>` : ""}</div><div class="gb-bpa-stub"><b class="gb-bpa-admit">${esc(s.stubTitle)}</b>${s.barcode ? `<div class="gb-bpa-bar" aria-hidden="true"></div>` : ""}${s.buttonLabel ? button({ label: s.buttonLabel, url: s.buttonUrl, extra: 'data-portal="signup"' }) : ""}</div></article>`;
    return wrap("boarding-pass", s, ctx, `${head(s, ctx)}${pass}`, id);
  },
  css: `.gb-bpa{display:grid;grid-template-columns:1fr 13rem;max-inline-size:46rem;margin-inline:auto;background:var(--gb-surface);border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.5);box-shadow:var(--gb-shadow);overflow:hidden}
.gb-bpa-main{padding:0 0 1.2rem;min-inline-size:0}.gb-bpa-top{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:.7rem 1.3rem;background:var(--gb-brand);color:var(--gb-on-brand)}.gb-bpa-air{font-size:1.05rem;letter-spacing:.04em;text-transform:uppercase}.gb-bpa-lab{font-size:.78rem;letter-spacing:.12em;text-transform:uppercase;opacity:.95}
.gb-bpa-route{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:1.3rem 1.3rem .6rem}.gb-bpa-code{display:block;font-size:clamp(2rem,6vw,3.2rem);line-height:1;font-weight:900;letter-spacing:.02em}.gb-bpa-city{display:block;margin-block-start:.25rem;color:var(--gb-muted);font-size:.85rem}.gb-bpa-to{text-align:end}.gb-bpa-plane{flex:none;inline-size:2.2rem;block-size:2.2rem;color:var(--gb-link);transform:rotate(90deg)}
.gb-bpa-details{display:grid;grid-template-columns:repeat(auto-fit,minmax(5.5rem,1fr));gap:.6rem 1rem;margin:.6rem 1.3rem 0;padding-block-start:.9rem;border-block-start:1px dashed var(--gb-line)}.gb-bpa-details div{min-inline-size:0}.gb-bpa-details dt{font-size:.7rem;letter-spacing:.1em;text-transform:uppercase;color:var(--gb-muted)}.gb-bpa-details dd{margin:0;font-weight:800;font-size:1.05rem}
.gb-bpa-pax{display:flex;flex-direction:column;margin:.9rem 1.3rem 0}.gb-bpa-pax span{font-size:.7rem;letter-spacing:.1em;text-transform:uppercase;color:var(--gb-muted)}.gb-bpa-pax b{font-size:1.1rem}
.gb-bpa-stub{position:relative;display:flex;flex-direction:column;justify-content:center;gap:.9rem;padding:1.3rem;border-inline-start:2px dashed var(--gb-line);text-align:center}.gb-bpa-stub::before,.gb-bpa-stub::after{content:"";position:absolute;inset-inline-start:-11px;inline-size:20px;block-size:20px;border-radius:50%;background:var(--gb-bg);border:1px solid var(--gb-line)}.gb-bpa-stub::before{inset-block-start:-11px}.gb-bpa-stub::after{inset-block-end:-11px}
.gb-bpa-admit{font-size:.8rem;letter-spacing:.14em;text-transform:uppercase}.gb-bpa-bar{block-size:3.4rem;background:repeating-linear-gradient(90deg,var(--gb-text) 0 2px,transparent 2px 4px,var(--gb-text) 4px 5px,transparent 5px 8px,var(--gb-text) 8px 11px,transparent 11px 13px)}.gb-bpa-stub .gb-btn{justify-content:center}
@media(max-width:640px){.gb-bpa{grid-template-columns:1fr}.gb-bpa-stub{border-inline-start:0;border-block-start:2px dashed var(--gb-line)}.gb-bpa-stub::before,.gb-bpa-stub::after{inset-block-start:-11px;inset-block-end:auto}.gb-bpa-stub::before{inset-inline-start:-11px}.gb-bpa-stub::after{inset-inline-start:auto;inset-inline-end:-11px}}`,
};

// ---- A chat conversation ----
const ChatSchema = Common.extend({
  ...SecHead, title: z.string().default("What readers say"), titleLevel: lvl.default(2),
  messages: z.array(z.object({ side: z.enum(["left", "right"]).default("left"), name: z.string().max(40).default(""), text: z.string().max(300) })).min(2).max(12)
    .default([{ side: "left", name: "Sam", text: "Is it really only one email a week?" }, { side: "right", name: "Editor", text: "Only one. Friday morning, no more." }, { side: "left", name: "Sam", text: "And it's worth opening?" }, { side: "right", name: "Editor", text: "Ask the 12,000 people who already read it." }, { side: "left", name: "Sam", text: "Okay, I'm in 🙌" }]),
  showTyping: z.boolean().default(true).describe("Three bouncing dots after the last message, as if someone is still typing."),
});
export const chatThread: SectionDef<typeof ChatSchema> = {
  type: "chat-thread", label: "Chat thread", category: "Community", pages: ["*"], schema: ChatSchema,
  render(s, ctx, id) {
    const av = (n: string) => `<span class="gb-cht-av" aria-hidden="true">${esc((n.trim()[0] ?? "•").toUpperCase())}</span>`;
    const li = s.messages.map((m) => `<li class="gb-cht-m gb-cht-${m.side === "right" ? "r" : "l"}">${av(m.name)}<div class="gb-cht-b">${m.name ? `<b class="gb-cht-n">${esc(m.name)}</b>` : ""}<p>${esc(m.text)}</p></div></li>`).join("");
    const last = s.messages[s.messages.length - 1];
    const typing = s.showTyping ? `<li class="gb-cht-typing gb-cht-${last?.side === "right" ? "l" : "r"}" aria-hidden="true">${av(last?.side === "right" ? s.messages.find((m) => m.side === "left")?.name ?? "" : s.messages.find((m) => m.side === "right")?.name ?? "")}<div class="gb-cht-b"><i></i><i></i><i></i></div></li>` : "";
    return wrap("chat-thread", s, ctx, `${head(s, ctx)}<ol class="gb-cht" data-gb-seq>${li}${typing}</ol>`, id);
  },
  css: `.gb-cht{list-style:none;margin:0 auto;padding:0;max-inline-size:36rem;display:flex;flex-direction:column;gap:.8rem}.gb-cht-m,.gb-cht-typing{display:flex;align-items:flex-end;gap:.6rem;max-inline-size:86%}.gb-cht-r{align-self:flex-end;flex-direction:row-reverse}.gb-cht-l{align-self:flex-start}
.gb-cht-av{flex:none;display:grid;place-items:center;inline-size:2.1rem;block-size:2.1rem;border-radius:50%;background:var(--gb-surface);border:1px solid var(--gb-line);font-size:.85rem;font-weight:800}.gb-cht-b{padding:.65rem .95rem;border-radius:1.1rem;min-inline-size:0}.gb-cht-b p{margin:0}.gb-cht-n{display:block;margin-block-end:.1rem;font-size:.72rem;letter-spacing:.04em;text-transform:uppercase;opacity:.8}
.gb-cht-l .gb-cht-b{background:var(--gb-surface);border:1px solid var(--gb-line);border-end-start-radius:.3rem}.gb-cht-r .gb-cht-b{background:var(--gb-brand);color:var(--gb-on-brand);border-end-end-radius:.3rem}
.gb-cht-typing .gb-cht-b{display:flex;gap:.28rem;align-items:center;padding-block:.95rem}.gb-cht-typing i{display:block;inline-size:.45rem;block-size:.45rem;border-radius:50%;background:currentColor;opacity:.5;animation:gb-cht-dot 1.1s ease-in-out infinite}.gb-cht-typing i:nth-child(2){animation-delay:.15s}.gb-cht-typing i:nth-child(3){animation-delay:.3s}@keyframes gb-cht-dot{40%{transform:translateY(-.3rem);opacity:1}}
.gb-seq-wait>li{opacity:0;transform:translateY(.7rem) scale(.97)}.gb-seq-go>li{animation:gb-cht-in .45s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*.55s)}@keyframes gb-cht-in{from{opacity:0;transform:translateY(.7rem) scale(.97)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.gb-cht-typing i{animation:none}.gb-seq-wait>li{opacity:1;transform:none}.gb-seq-go>li{animation:none}}`,
};

// ---- Progress rings ----
const RingSchema = Common.extend({
  ...SecHead, title: z.string().default("By the numbers"), titleLevel: lvl.default(2),
  items: z.array(z.object({ value: z.number().min(0).max(100).default(80), label: z.string().max(60), text: z.string().max(160).default("") })).min(1).max(6)
    .default([{ value: 92, label: "Open rate", text: "Readers who open every issue." }, { value: 78, label: "Come back", text: "Return the following week." }, { value: 100, label: "Ad-free", text: "Always has been." }]),
  unit: z.string().max(4).default("%"), size: z.enum(["small", "normal", "large"]).default("normal"), thickness: z.enum(["thin", "normal", "thick"]).default("normal"), tone: z.enum(["brand", "text"]).default("brand"),
});
export const ringGauges: SectionDef<typeof RingSchema> = {
  type: "ring-gauges", label: "Progress rings", category: "Features", pages: ["*"], schema: RingSchema,
  render(s, ctx, id) {
    const li = s.items.map((i) => `<li class="gb-rng-i"><div class="gb-rng-ring" style="--p:${i.value}" data-gb-ring="${i.value}" role="img" aria-label="${esc(`${i.value}${s.unit} ${i.label}`)}"><span class="gb-rng-val" aria-hidden="true">${i.value}${esc(s.unit)}</span></div><b class="gb-rng-label">${esc(i.label)}</b>${i.text ? `<p class="gb-rng-text">${esc(i.text)}</p>` : ""}</li>`).join("");
    return wrap("ring-gauges", s, ctx, `${head(s, ctx)}<ul class="gb-rng gb-rngs-${s.size} gb-rngt-${s.thickness} gb-rngc-${s.tone}">${li}</ul>`, id);
  },
  css: `@property --p{syntax:"<number>";inherits:true;initial-value:0}
.gb-rng{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:2rem 1.5rem;justify-items:center;text-align:center;--gb-rd:9rem;--gb-rth:12px;--gb-ring:var(--gb-brand)}.gb-rngs-small{--gb-rd:6.5rem}.gb-rngs-normal{--gb-rd:9rem}.gb-rngs-large{--gb-rd:12rem}.gb-rngt-thin{--gb-rth:6px}.gb-rngt-normal{--gb-rth:12px}.gb-rngt-thick{--gb-rth:20px}.gb-rngc-text{--gb-ring:var(--gb-text)}.gb-rngc-brand{--gb-ring:var(--gb-brand)}
.gb-rng-i{display:flex;flex-direction:column;align-items:center;gap:.5rem}.gb-rng-ring{position:relative;display:grid;place-items:center;inline-size:var(--gb-rd);aspect-ratio:1;transition:--p 1.4s cubic-bezier(.2,.8,.2,1)}.gb-rng-ring::before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(var(--gb-ring) calc(var(--p)*1%),var(--gb-line) 0);-webkit-mask:radial-gradient(farthest-side,#0000 calc(100% - var(--gb-rth)),#000 calc(100% - var(--gb-rth) + 1px));mask:radial-gradient(farthest-side,#0000 calc(100% - var(--gb-rth)),#000 calc(100% - var(--gb-rth) + 1px))}
.gb-rng-val{position:relative;font-family:var(--gb-font-h);font-weight:900;font-size:calc(var(--gb-rd)*.27);letter-spacing:-.02em}.gb-rng-label{font-size:1.05rem}.gb-rng-text{margin:0;color:var(--gb-muted);font-size:.9rem;max-inline-size:14rem}
@media(prefers-reduced-motion:reduce){.gb-rng-ring{transition:none}}`,
};

// ---- Panels that expand on hover ----
const ExpSchema = Common.extend({
  ...SecHead, title: z.string().default("Pick a path"), titleLevel: lvl.default(2),
  items: z.array(z.object({ title: z.string().max(50), text: z.string().max(200).default(""), image: z.string().default(""), linkLabel: z.string().default(""), link: z.string().default("") })).min(2).max(5)
    .default([{ title: "Read", text: "Essays and interviews, every Friday.", image: "", linkLabel: "Start here", link: "/blog/" }, { title: "Listen", text: "Audio versions for the commute.", image: "", linkLabel: "", link: "" }, { title: "Join", text: "Members get the archive and a seat at the table.", image: "", linkLabel: "See plans", link: "#/portal/signup" }, { title: "Meet", text: "Twice a year, in person.", image: "", linkLabel: "", link: "" }]),
  open: z.number().int().min(1).max(5).default(1).describe("Which panel is open until a visitor points at another."), height: z.enum(["medium", "tall"]).default("tall"),
});
export const expandingPanels: SectionDef<typeof ExpSchema> = {
  type: "expanding-panels", label: "Expanding panels", category: "Features", pages: ["*"], schema: ExpSchema,
  render(s, ctx, id) {
    const li = s.items.map((i, n) => { const d = ctx.dims(i.image); const im = i.image ? `<img class="gb-exp-img" src="${ctx.img(i.image)}" alt="" width="${d?.w ?? 900}" height="${d?.h ?? 1200}" loading="lazy" decoding="async">` : ""; const a = i.linkLabel && i.link ? `<a class="gb-exp-a" href="${esc(url(i.link))}">${esc(i.linkLabel)}</a>` : ""; return `<li class="gb-exp-p${n + 1 === s.open ? " gb-exp-start" : ""}" tabindex="0">${im}<div class="gb-exp-c"><h3 class="gb-exp-t">${esc(i.title)}</h3><div class="gb-exp-x">${i.text ? `<p>${esc(i.text)}</p>` : ""}${a}</div></div></li>`; }).join("");
    return wrap("expanding-panels", s, ctx, `${head(s, ctx)}<ul class="gb-exp gb-exph-${s.height}">${li}</ul>`, id);
  },
  css: `.gb-exp{list-style:none;margin:0;padding:0;display:flex;gap:.6rem;--gb-exh:26rem}.gb-exph-medium{--gb-exh:20rem}.gb-exph-tall{--gb-exh:26rem}
.gb-exp-p{position:relative;flex:1 1 0;min-inline-size:3.4rem;block-size:var(--gb-exh);overflow:hidden;border-radius:calc(var(--gb-radius)*1.5);color:#fff;background:linear-gradient(160deg,color-mix(in srgb,var(--gb-brand) 38%,#0b0b12),#0b0b12);transition:flex-grow .55s cubic-bezier(.2,.8,.2,1);outline-offset:3px;cursor:pointer}.gb-exp-p:nth-child(2){background:linear-gradient(160deg,color-mix(in srgb,var(--gb-brand) 32%,#0b0b12),#0b0b12)}.gb-exp-p:nth-child(3){background:linear-gradient(160deg,color-mix(in srgb,var(--gb-brand) 27%,#0b0b12),#0b0b12)}.gb-exp-p:nth-child(4){background:linear-gradient(160deg,color-mix(in srgb,var(--gb-brand) 35%,#0b0b12),#0b0b12)}.gb-exp-p:nth-child(5){background:linear-gradient(160deg,color-mix(in srgb,var(--gb-brand) 30%,#0b0b12),#0b0b12)}
.gb-exp-p:hover,.gb-exp-p:focus-within,.gb-exp:not(:hover):not(:focus-within) .gb-exp-start{flex-grow:5}.gb-exp-img{position:absolute;inset:0;inline-size:100%;block-size:100%;object-fit:cover;opacity:.55}.gb-exp-c{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;gap:.5rem;padding:1.2rem;background:linear-gradient(to top,rgba(0,0,0,.6),transparent 70%)}
.gb-exp-t{margin:0;font-size:1.4rem;color:#fff;white-space:nowrap;writing-mode:vertical-rl;transform:rotate(180deg);align-self:flex-start;transition:all .3s}.gb-exp-p:hover .gb-exp-t,.gb-exp-p:focus-within .gb-exp-t,.gb-exp:not(:hover):not(:focus-within) .gb-exp-start .gb-exp-t{writing-mode:horizontal-tb;transform:none;font-size:1.9rem}
.gb-exp-x{opacity:0;max-block-size:0;overflow:hidden;transition:opacity .35s .15s}.gb-exp-x p{margin:0 0 .6rem;color:#f1f5f9;max-inline-size:26rem}.gb-exp-p:hover .gb-exp-x,.gb-exp-p:focus-within .gb-exp-x,.gb-exp:not(:hover):not(:focus-within) .gb-exp-start .gb-exp-x{opacity:1;max-block-size:12rem}.gb-exp-a{color:#fff;font-weight:700;text-decoration:underline}
@media(max-width:720px){.gb-exp{flex-direction:column}.gb-exp-p{flex:none;block-size:auto;min-block-size:11rem}.gb-exp-c{position:relative;inset:auto;min-block-size:11rem;justify-content:flex-end}.gb-exp-t,.gb-exp-p:hover .gb-exp-t{writing-mode:horizontal-tb;transform:none;font-size:1.5rem}.gb-exp-x{opacity:1;max-block-size:none}}
@media(prefers-reduced-motion:reduce){.gb-exp-p,.gb-exp-x,.gb-exp-t{transition:none}}`,
};

// ---- Words that light up as you scroll ----
const RevealSchema = Common.extend({
  eyebrow: z.string().max(60).default(""),
  text: z.string().max(900).default("We think the best writing takes its time. So we publish less, edit more and *never* chase the feed. Every issue is something we would want to read ourselves.").describe("Wrap words in *stars* to colour them."),
  size: z.enum(["large", "xl"]).default("large"), align: z.enum(["theme", "start", "center"]).default("theme"),
});
export const scrollRevealText: SectionDef<typeof RevealSchema> = {
  type: "scroll-reveal-text", label: "Words that light up", category: "Content", pages: ["*"], schema: RevealSchema,
  render(s, ctx, id) {
    let words = ""; for (const m of s.text.matchAll(/\*([^*]+)\*|(\S+)/g)) { if (m[1]) for (const w of m[1].split(/\s+/).filter(Boolean)) words += `<span class="gb-srv-w gb-srv-a">${esc(w)}</span> `; else words += `<span class="gb-srv-w">${esc(m[2])}</span> `; }
    return wrap("scroll-reveal-text", s, ctx, `<div class="gb-srv-wrap gb-align-${alignOf(s.align, ctx)}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<p class="gb-srv gb-srvs-${s.size}" data-gb-reveal>${words.trim()}</p></div>`, id);
  },
  css: `.gb-srv-wrap{max-inline-size:56rem;margin-inline:auto}.gb-srv-wrap.gb-align-center{text-align:center}.gb-srv{margin:.4rem 0 0;font-family:var(--gb-font-h);font-weight:800;line-height:1.18;letter-spacing:-.02em;text-wrap:balance}.gb-srvs-large{font-size:clamp(1.7rem,4.2vw,3rem)}.gb-srvs-xl{font-size:clamp(2.1rem,5.6vw,4.2rem)}
.gb-srv-w{transition:opacity .3s}.gb-srv-a{color:var(--gb-link)}.gb-srv-js .gb-srv-w{opacity:.18}.gb-srv-js .gb-srv-w.on{opacity:1}@media(prefers-reduced-motion:reduce){.gb-srv-w{transition:none}}`,
};

// ---- A terminal that types ----
const TermSchema = Common.extend({
  ...SecHead, title: z.string().default(""), titleLevel: lvl.default(2), windowTitle: z.string().max(40).default("~/newsletter"), prompt: z.string().max(3).default("$"),
  lines: z.string().max(1500).default("$ write essay.md\nSaved draft: essay.md (1,204 words)\n$ send --to subscribers\nSending to 12,400 readers…\n✔ Delivered. Open rate 58%").describe("One line each. Lines that start with the prompt are typed as commands; the rest appear as output."),
  tone: z.enum(["dark", "light"]).default("dark"), speed: z.enum(["slow", "normal", "fast"]).default("normal"),
});
export const terminal: SectionDef<typeof TermSchema> = {
  type: "terminal", label: "Terminal", category: "Docs", pages: ["*"], schema: TermSchema,
  render(s, ctx, id) {
    const p = s.prompt.trim() || "$";
    const li = lines(s.lines).slice(0, 24).map((l) => (l.startsWith(`${p} `) ? `<span class="gb-trm-l gb-trm-cmd"><span class="gb-trm-p">${esc(p)}</span> <span class="gb-trm-t">${esc(l.slice(p.length + 1))}</span></span>` : `<span class="gb-trm-l gb-trm-out">${esc(l)}</span>`)).join("");
    return wrap("terminal", s, ctx, `${head(s, ctx)}<div class="gb-trm gb-trmt-${s.tone}" data-gb-term data-speed="${s.speed}"><div class="gb-trm-bar" aria-hidden="true"><i></i><i></i><i></i><span class="gb-trm-title">${esc(s.windowTitle)}</span></div><pre class="gb-trm-body"><code>${li}<span class="gb-trm-cur" aria-hidden="true"></span></code></pre></div>`, id);
  },
  css: `.gb-trm{max-inline-size:44rem;margin-inline:auto;border-radius:calc(var(--gb-radius)*1.2);overflow:hidden;box-shadow:0 18px 40px rgba(0,0,0,.28);font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:.92rem}
.gb-trmt-dark{--trm-bg:#0d1117;--trm-bar:#161b22;--trm-fg:#e6edf3;--trm-p:#7ee787;--trm-mute:#8b949e}.gb-trmt-light{--trm-bg:var(--gb-surface);--trm-bar:var(--gb-line);--trm-fg:var(--gb-text);--trm-p:var(--gb-link);--trm-mute:var(--gb-muted)}
.gb-trm-bar{display:flex;align-items:center;gap:.4rem;padding:.6rem .9rem;background:var(--trm-bar)}.gb-trm-bar i{display:block;inline-size:.7rem;block-size:.7rem;border-radius:50%;background:#ff5f56}.gb-trm-bar i:nth-child(2){background:#ffbd2e}.gb-trm-bar i:nth-child(3){background:#27c93f}.gb-trm-title{margin-inline-start:.6rem;color:var(--trm-mute);font-size:.8rem}
.gb-trm-body{margin:0;padding:1rem 1.2rem 1.2rem;background:var(--trm-bg);color:var(--trm-fg);overflow-x:auto;line-height:1.65;white-space:pre-wrap}.gb-trm-body code{font:inherit}.gb-trm-l{display:block}.gb-trm-l[hidden]{display:none}.gb-trm-cmd{color:var(--trm-fg)}.gb-trm-p{color:var(--trm-p);font-weight:700}.gb-trm-t{color:var(--trm-fg)}.gb-trm-out{color:var(--trm-mute)}
.gb-trm-cur{display:inline-block;inline-size:.55em;block-size:1.05em;vertical-align:-.15em;background:var(--trm-fg);animation:gb-trm 1s steps(1) infinite}@keyframes gb-trm{50%{opacity:0}}@media(prefers-reduced-motion:reduce){.gb-trm-cur{animation:none}}`,
};

// ---- A film strip of posts ----
const FilmSchema = Common.extend({
  ...SecHead, title: z.string().default("Latest frames"), titleLevel: lvl.default(2), limit: z.number().int().min(4).max(12).default(8), featuredOnly: FeaturedOnly, tag: TagFilter, author: AuthorFilter,
  numbers: z.boolean().default(true).describe("Print a frame number like 12A on each frame's edge."),
});
export const filmStrip: SectionDef<typeof FilmSchema> = {
  type: "film-strip", label: "Film strip", category: "Blog", pages: ["*"], schema: FilmSchema,
  render(s, ctx, id) {
    const li = `<li class="gb-flm-f"><a class="gb-flm-a" href="{{url}}"><span class="gb-flm-img">{{#if feature_image}}<img ${responsiveSrc("feature_image", "(min-width:720px) 18rem, 78vw", "m")} alt="" width="600" height="400" loading="lazy" decoding="async">{{/if}}</span>${s.numbers ? `<span class="gb-flm-num" aria-hidden="true">▶ {{@number}}A</span>` : ""}<span class="gb-flm-cap">{{title}}</span></a></li>`;
    return wrap("film-strip", s, ctx, `${head(s, ctx)}${get(s.limit, s, `<div class="gb-flm" role="region" aria-label="${esc(s.title || "Posts")}" tabindex="0"><ol class="gb-flm-strip">{{#foreach posts}}${li}{{/foreach}}</ol></div>`)}`, id);
  },
  css: `.gb-flm{overflow-x:auto;scroll-snap-type:x proximity;border-radius:var(--gb-radius);outline-offset:3px}.gb-flm-strip{display:flex;list-style:none;margin:0;padding:0;inline-size:max-content;min-inline-size:100%;background:#151515}
.gb-flm-f{position:relative;flex:0 0 min(78vw,18rem);padding-block:26px;border-inline-end:2px solid #000;scroll-snap-align:start}.gb-flm-f::before,.gb-flm-f::after{content:"";position:absolute;inset-inline:0;block-size:10px;background:repeating-linear-gradient(90deg,rgba(255,255,255,.88) 0 12px,transparent 12px 24px);-webkit-mask:linear-gradient(#000,#000);opacity:.9}.gb-flm-f::before{inset-block-start:8px}.gb-flm-f::after{inset-block-end:8px}
.gb-flm-a{display:block;padding-inline:.7rem;color:#e8e8e8;text-decoration:none}.gb-flm-img{display:block;aspect-ratio:3/2;overflow:hidden;background:linear-gradient(135deg,#2a2a2a,#3b3b3b)}.gb-flm-img img{display:block;inline-size:100%;block-size:100%;object-fit:cover;filter:sepia(.25) contrast(1.05);transition:filter .3s}.gb-flm-a:hover .gb-flm-img img,.gb-flm-a:focus-visible .gb-flm-img img{filter:none}
.gb-flm-num{display:block;margin-block:.4rem 0;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.72rem;letter-spacing:.1em;color:#f5b041}.gb-flm-cap{display:-webkit-box;margin-block-start:.35rem;font-weight:700;line-height:1.3;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-block-size:2.6em}.gb-flm-a:hover .gb-flm-cap{text-decoration:underline}
@media(prefers-reduced-motion:reduce){.gb-flm-img img{transition:none}}`,
};

export const WILD_SECTIONS = [heroTypewriter, flipCards, receipt, boardingPass, chatThread, ringGauges, expandingPanels, scrollRevealText, terminal, filmStrip];
