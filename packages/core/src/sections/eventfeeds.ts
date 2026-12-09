import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, SecHead, fmt, HeadAlign, ADD_EVENT_LABEL, ADD_EVENT_CSS, addEventLink } from "./kit.ts";
import { EVENTS, EVENT_OPTS, DEF_EVENTS } from "./postaside.ts";

// Three more ways to show upcoming events: a scrolling ticker, an "up next" countdown list and a row of ticket stubs. Like the other
// events lists they take their events from what you type here and from the Google Calendar in Design → Events calendar, sort by date,
// hide past events for visitors, and show everything (in order) when scripts do not run.
const sorted = (items: any[]) => [...items].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
const when = (e: any, o: Intl.DateTimeFormatOptions) => [fmt(e.date, o), e.time].filter(Boolean).join(" · ");
const link = (e: any, inner: string, cls = "") => (e.url ? `<a${cls ? ` class="${cls}"` : ""} href="${url(e.url)}">${inner}</a>` : inner);

// ---- 1. Event ticker ----
const TickSchema = Common.extend({
  label: z.string().max(30).default("Coming up").describe("A short badge at the start of the strip. Leave empty for none."),
  events: EVENTS.default(DEF_EVENTS), ...EVENT_OPTS, eventCount: z.number().int().min(1).max(12).default(8).describe("The most upcoming events to show. Past events are hidden automatically."),
  speed: z.enum(["slow", "normal", "fast"]).default("normal"), style: z.enum(["bar", "outline"]).default("bar").describe("bar: a solid brand-coloured strip. outline: a light strip with a border."),
  pauseButton: z.boolean().default(true).describe("A Pause button, so nobody has to chase moving text. Moving stops by itself on hover and focus, and for visitors who ask for less motion."),
  addLabel: ADD_EVENT_LABEL,
});
export const eventTicker: SectionDef<typeof TickSchema> = {
  type: "event-ticker", label: "Event ticker", category: "Events", pages: ["*"], schema: TickSchema,
  render(s, ctx, id) {
    const evs = sorted(s.events); const li = (copy: boolean) => evs.map((e) => { let x = `<li class="gb-etk-i" data-gb-date="${esc(e.date)}"><span class="gb-etk-dot" aria-hidden="true"></span><time datetime="${esc(e.date)}">${esc(when(e, { weekday: "short", month: "short", day: "numeric" }))}</time> ${link(e, `<b>${esc(e.title)}</b>`)}${e.place ? ` <span class="gb-etk-pl">${esc(e.place)}</span>` : ""}${addEventLink(e, s.addLabel, "gb-etk-add", { iconOnly: true, name: `${s.addLabel}: ${e.title}` })}</li>`; if (copy) x = x.replaceAll("<a ", '<a tabindex="-1" '); return x; }).join("");
    const secs = Math.max(24, evs.length * ({ slow: 12, normal: 8, fast: 5 }[s.speed as "slow"])); const n = `gb-etk-${String(id ?? "x").replace(/[^\w-]/g, "")}`;
    const pause = s.pauseButton ? `<input class="gb-etk-chk" type="checkbox" id="${n}"><label class="gb-etk-btn" for="${n}"><span class="gb-etk-on">${esc(ctx.t("Pause"))}</span><span class="gb-etk-off">${esc(ctx.t("Resume"))}</span></label>` : "";
    const ul = (copy: boolean) => `<ul class="gb-etk-list" data-gb-hidepast data-gb-max="${s.eventCount}"${copy ? ' aria-hidden="true"' : ""}>${li(copy)}</ul>`;
    return wrap("event-ticker", s, ctx, `<div class="gb-etk gb-etk-${s.style}" style="--gb-etk-d:${secs}s">${pause}${s.label ? `<span class="gb-etk-lab">${esc(s.label)}</span>` : ""}<div class="gb-etk-view" role="region" aria-label="${esc(s.label || "Events")}" tabindex="0"><div class="gb-etk-lane">${ul(false)}${ul(true)}</div></div></div>`, id);
  },
  css: `${ADD_EVENT_CSS}.gb-etk-i .gb-btn.gb-etk-add{align-self:center;margin:0;padding:.2rem;min-block-size:1.75rem;min-inline-size:1.75rem}.gb-etk-bar .gb-btn.gb-etk-add{background:var(--gb-on-brand);color:var(--gb-brand);border-color:var(--gb-on-brand)}.gb-etk-bar .gb-btn.gb-etk-add:hover{filter:brightness(.92);background:var(--gb-on-brand);color:var(--gb-brand)}.gb-etk{display:flex;align-items:stretch;border-radius:999px;overflow:hidden;position:relative}.gb-etk-bar{background:var(--gb-brand);color:var(--gb-on-brand)}.gb-etk-outline{border:1px solid var(--gb-line);background:var(--gb-surface);color:var(--gb-text)}
.gb-etk-chk{position:absolute;inline-size:1px;block-size:1px;opacity:0;pointer-events:none}.gb-etk-lab{flex:none;display:flex;align-items:center;padding-inline:1.1rem;font-size:.75rem;font-weight:800;text-transform:uppercase;letter-spacing:.09em;background:var(--gb-text);color:var(--gb-bg)}.gb-etk-outline .gb-etk-lab{background:var(--gb-brand);color:var(--gb-on-brand)}
.gb-etk-view{flex:1;min-width:0;overflow:hidden;display:flex;align-items:center;padding-block:.7rem}.gb-etk-view:focus-visible{outline:3px solid var(--gb-link);outline-offset:-3px}.gb-etk-lane{display:flex;inline-size:max-content;animation:gb-etk-run var(--gb-etk-d,40s) linear infinite}
.gb-etk-list{list-style:none;margin:0;padding:0;display:flex;flex:none}.gb-etk-i{display:flex;align-items:baseline;gap:.5rem;padding-inline:1.4rem;white-space:nowrap}.gb-etk-i[hidden]{display:none}.gb-etk-i b{font-weight:700}.gb-etk-i a{color:inherit;text-decoration:none}.gb-etk-i a:hover b{text-decoration:underline}.gb-etk-pl{opacity:.8;font-size:.9em}
.gb-etk-dot{inline-size:.5rem;block-size:.5rem;border-radius:50%;background:currentColor;opacity:.6;align-self:center}.gb-etk-i time{font-size:.85rem;font-weight:700;opacity:.9}
.gb-etk-btn{flex:none;display:flex;align-items:center;justify-content:center;min-inline-size:5.2rem;min-block-size:2.75rem;padding-inline:1rem;font-size:.8rem;font-weight:700;cursor:pointer;border-inline-start:1px solid color-mix(in srgb,currentColor 30%,transparent);order:3}.gb-etk-btn:hover{background:color-mix(in srgb,currentColor 12%,transparent)}.gb-etk-off{display:none}
.gb-etk-chk:checked~.gb-etk-btn .gb-etk-on{display:none}.gb-etk-chk:checked~.gb-etk-btn .gb-etk-off{display:inline}.gb-etk-chk:checked~.gb-etk-view .gb-etk-lane{animation-play-state:paused}.gb-etk-chk:focus-visible~.gb-etk-btn{outline:3px solid var(--gb-link);outline-offset:-3px}
.gb-etk-view:hover .gb-etk-lane,.gb-etk-view:focus-within .gb-etk-lane{animation-play-state:paused}@keyframes gb-etk-run{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@media(prefers-reduced-motion:reduce){.gb-etk-lane{animation:none}.gb-etk-view{overflow-x:auto}.gb-etk-list[aria-hidden]{display:none}.gb-etk-btn{display:none}}`,
};

// ---- 2. Up next: the next event large with a countdown, the rest in a list with "in 3 days" chips ----
const NextSchema = Common.extend({
  ...SecHead, title: z.string().default("Up next"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  events: EVENTS.default(DEF_EVENTS), ...EVENT_OPTS, eventCount: z.number().int().min(1).max(12).default(5).describe("The most upcoming events to show, the next one included. Past events are hidden automatically."),
  linkLabel: z.string().max(40).default("Details").describe("The words on each event's link. Leave empty to link the title only."),
  addLabel: ADD_EVENT_LABEL,
});
export const eventUpNext: SectionDef<typeof NextSchema> = {
  type: "event-up-next", label: "Event up next", category: "Events", pages: ["*"], schema: NextSchema,
  render(s, ctx, id) {
    const li = sorted(s.events).map((e) => `<li class="gb-eun-i" data-gb-date="${esc(e.date)}"><time class="gb-eun-d" datetime="${esc(e.date)}"><span>${esc(fmt(e.date, { month: "short" }))}</span><b>${esc(fmt(e.date, { day: "numeric" }))}</b></time><div class="gb-eun-b"><h3 class="gb-eun-t">${link(e, esc(e.title))}</h3><p class="gb-eun-m">${esc([fmt(e.date, { weekday: "long" }), e.time, e.place].filter(Boolean).join(" · "))}</p>${e.url && s.linkLabel ? `<a class="gb-eun-go" href="${url(e.url)}">${esc(s.linkLabel)}</a>` : ""}${addEventLink(e, s.addLabel, "gb-eun-add")}</div><span class="gb-eun-rel" data-gb-rel></span></li>`).join("");
    return wrap("event-up-next", s, ctx, `${head(s, ctx)}<ol class="gb-eun" data-gb-hidepast data-gb-max="${s.eventCount}" data-t-today="${esc(ctx.t("Today"))}" data-t-tomorrow="${esc(ctx.t("Tomorrow"))}" data-t-in="${esc(ctx.t("In {n} days"))}">${li}</ol>`, id);
  },
  css: `${ADD_EVENT_CSS}.gb-eun-i[data-gb-next] .gb-btn.gb-eun-add{background:transparent;color:inherit;border-color:currentColor}.gb-eun-i[data-gb-next] .gb-btn.gb-eun-add:hover{background:var(--gb-on-brand);color:var(--gb-brand)}.gb-eun{list-style:none;margin:0 auto;padding:0;max-inline-size:46rem;display:grid;gap:.75rem}.gb-eun-i{display:flex;gap:1rem;align-items:center;padding:.9rem 1.1rem;border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.25);background:var(--gb-surface)}.gb-eun-i[hidden]{display:none}
.gb-eun-d{flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;inline-size:3.6rem;padding-block:.4rem;border-radius:var(--gb-radius);background:var(--gb-bg);border:1px solid var(--gb-line);line-height:1}.gb-eun-d span{font-size:.7rem;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:var(--gb-muted)}.gb-eun-d b{font-family:var(--gb-font-h);font-size:1.5rem;margin-block-start:.15rem}
.gb-eun-b{flex:1;min-width:0}.gb-eun-t{margin:0;font-family:var(--gb-font-h);font-size:1.1rem;line-height:1.25;overflow-wrap:anywhere}.gb-eun-t a{color:var(--gb-text);text-decoration:none}.gb-eun-t a:hover{color:var(--gb-link);text-decoration:underline}.gb-eun-m{margin:.15rem 0 0;font-size:.9rem;color:var(--gb-muted)}.gb-eun-go{display:inline-block;margin-block-start:.35rem;font-weight:700;color:var(--gb-link)}
.gb-eun-rel{flex:none;padding:.25rem .7rem;border-radius:999px;font-size:.8rem;font-weight:700;background:var(--gb-bg);border:1px solid var(--gb-line);color:var(--gb-text);white-space:nowrap}.gb-eun-rel:empty{display:none}
.gb-eun-i[data-gb-next]{flex-wrap:wrap;padding:1.4rem 1.5rem;border:0;background:var(--gb-brand);color:var(--gb-on-brand);box-shadow:0 10px 30px -12px var(--gb-brand)}.gb-eun-i[data-gb-next] .gb-eun-d{inline-size:5rem;padding-block:.7rem;background:var(--gb-on-brand);color:var(--gb-brand);border-color:transparent}.gb-eun-i[data-gb-next] .gb-eun-d span{color:var(--gb-brand)}.gb-eun-i[data-gb-next] .gb-eun-d b{font-size:2.3rem}
.gb-eun-i[data-gb-next] .gb-eun-t{font-size:clamp(1.4rem,3.5vw,2rem)}.gb-eun-i[data-gb-next] .gb-eun-t a,.gb-eun-i[data-gb-next] .gb-eun-m,.gb-eun-i[data-gb-next] .gb-eun-go{color:inherit}.gb-eun-i[data-gb-next] .gb-eun-m{opacity:.9}.gb-eun-i[data-gb-next] .gb-eun-rel{background:var(--gb-on-brand);color:var(--gb-brand);border-color:transparent;font-size:.9rem}
@media(max-width:520px){.gb-eun-i{flex-wrap:wrap}.gb-eun-rel{margin-inline-start:4.6rem}}`,
};

// ---- 3. Ticket stubs ----
const StubSchema = Common.extend({
  ...SecHead, title: z.string().default("Get your ticket to the next one"), titleLevel: lvl.default(2),
  events: EVENTS.default(DEF_EVENTS), ...EVENT_OPTS, eventCount: z.number().int().min(1).max(12).default(6).describe("The most upcoming events to show. Past events are hidden automatically."),
  admit: z.string().max(30).default("Admit one").describe("The small line at the top of each ticket."), linkLabel: z.string().max(40).default("Details").describe("The words on each ticket's link. Leave empty to link the title only."),
  addLabel: ADD_EVENT_LABEL,
});
export const eventTickets: SectionDef<typeof StubSchema> = {
  type: "event-tickets", label: "Event ticket stubs", category: "Events", pages: ["*"], schema: StubSchema,
  render(s, ctx, id) {
    const li = sorted(s.events).map((e, i) => `<li class="gb-ets-t gb-ets-c${i % 3}" data-gb-date="${esc(e.date)}"><time class="gb-ets-stub" datetime="${esc(e.date)}"><span>${esc(fmt(e.date, { month: "short" }))}</span><b>${esc(fmt(e.date, { day: "numeric" }))}</b><span>${esc(fmt(e.date, { weekday: "short" }))}</span></time><div class="gb-ets-main">${s.admit ? `<p class="gb-ets-k">${esc(s.admit)}</p>` : ""}<h3 class="gb-ets-title">${link(e, esc(e.title))}</h3><p class="gb-ets-m">${esc([e.time, e.place].filter(Boolean).join(" · "))}</p>${e.url && s.linkLabel ? `<a class="gb-ets-go" href="${url(e.url)}">${esc(s.linkLabel)}</a>` : ""}${addEventLink(e, s.addLabel, "gb-ets-add")}</div></li>`).join("");
    return wrap("event-tickets", s, ctx, `${head(s, ctx)}<div class="gb-ets" role="region" aria-label="${esc(s.title || "Events")}" tabindex="0"><ol class="gb-ets-row" data-gb-hidepast data-gb-max="${s.eventCount}">${li}</ol></div>`, id);
  },
  css: `${ADD_EVENT_CSS}.gb-ets{overflow-x:auto;padding:.9rem .25rem 1.2rem;scroll-snap-type:x proximity}.gb-ets:focus-visible{outline:3px solid var(--gb-link);outline-offset:2px}.gb-ets-row{list-style:none;margin:0;padding:0;display:flex;gap:1.1rem;inline-size:max-content;min-inline-size:100%}
.gb-ets-t{--gb-ets-c:var(--gb-brand);--gb-ets-f:var(--gb-on-brand);position:relative;display:flex;flex:none;inline-size:min(21rem,82vw);scroll-snap-align:start;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface);box-shadow:0 8px 18px -12px rgba(0,0,0,.4)}.gb-ets-t[hidden]{display:none}.gb-ets-c0{--gb-ets-c:var(--gb-brand);--gb-ets-f:var(--gb-on-brand)}.gb-ets-c1{--gb-ets-c:var(--gb-text);--gb-ets-f:var(--gb-bg)}.gb-ets-c2{--gb-ets-c:var(--gb-surface);--gb-ets-f:var(--gb-link)}
.gb-ets-stub{flex:none;inline-size:5.6rem;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.1rem;padding:1rem .4rem;background:var(--gb-ets-c);color:var(--gb-ets-f);border-start-start-radius:var(--gb-radius);border-end-start-radius:var(--gb-radius);border-inline-end:2px dashed color-mix(in srgb,var(--gb-ets-f) 70%,transparent)}.gb-ets-stub span{font-size:.75rem;font-weight:800;text-transform:uppercase;letter-spacing:.1em}.gb-ets-stub b{font-family:var(--gb-font-h);font-size:2.4rem;line-height:1}
.gb-ets-t::before,.gb-ets-t::after{content:"";position:absolute;inset-inline-start:calc(5.6rem - .6rem);inline-size:1.2rem;block-size:1.2rem;border-radius:50%;background:var(--gb-bg);border:1px solid var(--gb-line)}.gb-ets-t::before{inset-block-start:-.6rem;clip-path:inset(50% 0 0 0)}.gb-ets-t::after{inset-block-end:-.6rem;clip-path:inset(0 0 50% 0)}
.gb-ets-main{flex:1;min-width:0;padding:1rem 1.1rem}.gb-ets-k{margin:0 0 .25rem;font-size:.72rem;font-weight:800;text-transform:uppercase;letter-spacing:.14em;color:var(--gb-muted)}.gb-ets-title{margin:0;font-family:var(--gb-font-h);font-size:1.2rem;line-height:1.25;overflow-wrap:anywhere}.gb-ets-title a{color:var(--gb-text);text-decoration:none}.gb-ets-title a:hover{color:var(--gb-link);text-decoration:underline}.gb-ets-m{margin:.3rem 0 0;font-size:.9rem;color:var(--gb-muted)}.gb-ets-go{display:inline-block;margin-block-start:.5rem;font-weight:700;color:var(--gb-link)}`,
};

export const EVENT_FEED_SECTIONS: SectionDef<any>[] = [eventTicker, eventUpNext, eventTickets];
