import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { DateStr, asFormat, fmt, head, initials, lvl, tile, TILE_CSS, validDate, HeadAlign, ADD_EVENT_LABEL, ADD_EVENT_URL, ADD_EVENT_CSS, addEventLink } from "./kit.ts";
import { formMarkup, FormFields, SpamFields } from "./forms.ts";
import { googleSubscribeUrl } from "../ics.ts";
import { UNUSED } from "../introspect.ts";

// ---- Event list ----
/** The "Add to Google Calendar" fields shared by the event list and the month calendar. */
const AddFields = {
  addButton: z.boolean().default(false).describe("Show a button that lets a visitor add your Google Calendar to their own calendars. Needs a public Google Calendar: the one in the box below, or the shared one set under Design → Events calendar."),
  addLabel: z.string().max(40).default("Add to Google Calendar").describe("Text of the button."),
};
/** The button, or nothing when it is off or there is no public calendar to add (a private iCal address is never used). */
function addToCalendar(s: { addButton?: boolean; addLabel?: string; googleCalendar?: string; useSiteCalendar?: boolean }, ctx: { design: { calendar?: { google?: string } }; t: (k: string) => string }): string {
  if (!s.addButton) return "";
  const src = String(s.googleCalendar ?? "").trim() || (s.useSiteCalendar === false ? "" : String(ctx.design.calendar?.google ?? "").trim());
  const href = googleSubscribeUrl(src); if (!href) return "";
  return `<p class="gb-ev-sub">${button({ label: s.addLabel || ctx.t("Add to Google Calendar"), url: href, ghost: true, icon: "calendar-plus", extra: 'target="_blank" rel="noopener noreferrer"' })}</p>`;
}
const SUB_CSS = ".gb-ev-sub{margin:1.5rem 0 0;text-align:center}";
const EventListSchema = Common.extend({
  title: z.string().default("Upcoming events"), titleLevel: lvl.default(2), headAlign: HeadAlign, hidePast: z.boolean().default(true), emptyText: z.boolean().default(true),
  layout: z.enum(["list", "cards", "timeline", "table"]).default("list").describe("list: one event per row. cards: a grid of cards. timeline: a vertical line with a dot for each event. table: compact rows with a column each for date, event and place."),
  columns: z.union([z.literal(2), z.literal(3)]).default(2).describe("Cards per row (cards layout)."),
  listWidth: z.enum(["narrow", "normal", "wide", "full"]).default("normal").describe("How wide the events block is inside the section."),
  dateStyle: z.enum(["tile", "plain", "none"]).default("tile").describe("tile: month over day in a coloured block. plain: the date as text. none: no separate date (it still appears in the details)."),
  cardStyle: z.enum(["bordered", "soft", "flat"]).default("bordered").describe("bordered: an outline and a soft fill. soft: a soft fill only. flat: no box, just thin lines between events."),
  groupBy: z.enum(["none", "month"]).default("none").describe("month: a month heading above each month's events."),
  highlightNext: z.boolean().default(false).describe("Emphasise the next upcoming event (it is worked out in the visitor's browser, so it stays right as dates pass)."),
  showRelative: z.boolean().default(false).describe("Add “Today”, “Tomorrow” or “In 5 days” next to the date. Needs Hide past events on."),
  maxShown: z.number().int().min(0).max(50).default(0).describe("Show at most this many upcoming events (0 = all). Needs Hide past events on."),
  showTime: z.boolean().default(true), showPlace: z.boolean().default(true), showTag: z.boolean().default(true),
  linkStyle: z.enum(["title", "button"]).default("title").describe("title: the event name is the link. button: a button after each event that has a link."),
  buttonLabel: z.string().max(40).default("Details").describe("Text of the button (button link style)."),
  eventAddLabel: ADD_EVENT_LABEL,
  useSiteCalendar: z.boolean().default(true).describe("Also list the events from the Google Calendar set under Design → Events calendar (if there is one). A calendar entered in the box below is used instead."),
  googleCalendar: z.string().max(400).default("").describe("Optional. A public Google Calendar: its calendar ID (like name@gmail.com) or its 'Public address in iCal format' link. Its events are added to any listed here each time the theme is built or deployed."),
  ...AddFields,
  googleLimit: z.number().int().min(1).max(100).default(10).describe("The most events to take from the Google Calendar (the soonest first). Events you list yourself are not counted."),
  items: z.array(z.object({ date: DateStr, time: asFormat(z.string().max(40), "time-text").default(""), title: z.string(), place: z.string().max(120).default(""), url: z.string().default(""), tag: z.string().max(30).default(""), addUrl: ADD_EVENT_URL })).max(400)
    .default([{ date: "2027-03-12", time: "7:00 pm", title: "Community meetup", place: "Town Hall", url: "", tag: "Meetup" }, { date: "2027-04-02", time: "10:00 am", title: "Spring workshop", place: "Online", url: "", tag: "Workshop" }, { date: "2027-05-21", time: "6:30 pm", title: "Annual gathering", place: "The Old Mill", url: "", tag: "" }]),
});
export const eventList: SectionDef<typeof EventListSchema> = {
  type: "event-list", label: "Event list", category: "Events", pages: ["*"], schema: EventListSchema,
  render(s, ctx, id) {
    const sorted = [...s.items].sort((a, b) => a.date.localeCompare(b.date));
    const item = (e: (typeof sorted)[number]) => {
      const t = s.linkStyle === "title" && e.url ? `<a href="${url(e.url)}">${esc(e.title)}</a>` : esc(e.title);
      const day = fmt(e.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
      const when = [day, s.showTime ? e.time : ""].filter(Boolean).join(" · ");
      const rel = s.showRelative && s.hidePast ? ` <span class="gb-evi-rel" data-gb-rel></span>` : "";
      const lead = s.layout === "timeline" ? `<span class="gb-evi-dot" aria-hidden="true"></span>` : s.layout === "table" || s.dateStyle === "none" ? "" : s.dateStyle === "plain" ? `<time class="gb-evi-when" datetime="${esc(e.date)}"><b>${esc(fmt(e.date, { day: "numeric" }))}</b> ${esc(fmt(e.date, { month: "short" }))}</time>` : tile(e.date);
      const add = addEventLink(e, s.eventAddLabel, "gb-evi-add");
      const meta = `<p class="gb-meta">${esc(when)}${rel}${s.showPlace && e.place ? ` · ${esc(e.place)}` : ""}</p>${add}`;
      const badge = s.showTag && e.tag ? ` <span class="gb-badge">${esc(e.tag)}</span>` : "";
      const btn = s.linkStyle === "button" && e.url ? `<div class="gb-evi-act">${button({ label: s.buttonLabel || ctx.t("Details"), url: e.url, ghost: true })}</div>` : "";
      if (s.layout === "table") return `<li class="gb-evi" data-gb-date="${esc(e.date)}"><time class="gb-evt-d" datetime="${esc(e.date)}">${esc(fmt(e.date, { month: "short", day: "numeric", year: "numeric" }))}${s.showTime && e.time ? `<span class="gb-meta"> ${esc(e.time)}</span>` : ""}${rel}</time><h3 class="gb-evi-title">${t}${badge}</h3>${s.showPlace ? `<span class="gb-evt-p gb-meta">${esc(e.place)}</span>` : ""}${btn || !add ? btn.replace("</div>", `${add}</div>`) : `<div class="gb-evi-act">${add}</div>`}</li>`;
      return `<li class="gb-evi" data-gb-date="${esc(e.date)}">${lead}<div class="gb-evi-body"><h3 class="gb-evi-title">${t}${badge}</h3>${meta}</div>${btn}</li>`;
    };
    let items = ""; let last = "";
    for (const e of sorted) {
      if (s.groupBy === "month") { const m = e.date.slice(0, 7); if (m !== last) { last = m; items += `<li class="gb-evm" data-gb-mh><h3 class="gb-evm-t">${esc(fmt(e.date, { month: "long", year: "numeric" }))}</h3></li>`; } }
      items += item(e);
    }
    const cls = `gb-evl gb-evl-${s.layout} gb-evs-${s.cardStyle} gb-evw-${s.listWidth} gb-evc-${s.columns}${s.highlightNext ? " gb-ev-hl" : ""}`;
    const attrs = `${s.hidePast ? " data-gb-hidepast" : ""}${s.hidePast && s.maxShown ? ` data-gb-max="${s.maxShown}"` : ""}${s.showRelative && s.hidePast ? ` data-t-today="${esc(ctx.t("Today"))}" data-t-tomorrow="${esc(ctx.t("Tomorrow"))}" data-t-in="${esc(ctx.t("In {n} days"))}"` : ""}`;
    return wrap("event-list", s, ctx, `${head(s, ctx)}<ol class="${cls}"${attrs}>${items}</ol>${s.hidePast && s.emptyText ? `<p class="gb-ev-empty gb-align-center" hidden>${esc(ctx.t("No upcoming events"))}</p>` : ""}${addToCalendar(s, ctx)}`, id);
  },
  css: `${SUB_CSS}${ADD_EVENT_CSS}${TILE_CSS}.gb-evl{list-style:none;margin:0 auto;padding:0;max-width:44rem;display:grid;gap:1rem}.gb-evw-normal{max-width:44rem}.gb-evl-list{gap:1rem}.gb-evw-narrow{max-width:34rem}.gb-evw-wide{max-width:64rem}.gb-evw-full{max-width:none}
.gb-evi{display:flex;gap:1.1rem;align-items:center;padding:1rem 1.25rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-evi-title{margin:0 0 .2rem;font-size:1.1rem}.gb-evi-title a{color:var(--gb-text);text-decoration:none}.gb-evi-title a:hover{color:var(--gb-link)}.gb-evi-body{flex:1;min-width:0}.gb-evi-body p{margin:0}.gb-evi-act{flex:none;margin-inline-start:auto}.gb-evi-act .gb-btn{padding:.35rem .9rem;font-size:.9rem}.gb-evi-when{flex:none;min-width:3.5rem;text-align:center;line-height:1.1;color:var(--gb-link)}.gb-evi-when b{display:block;font-size:1.7rem;font-family:var(--gb-font-h)}.gb-evi-rel{color:var(--gb-link);font-weight:600}
.gb-ev-empty{color:var(--gb-muted)}.gb-ev-empty[hidden]{display:none}.gb-evi[hidden],.gb-evm[hidden]{display:none}
.gb-evs-soft .gb-evi{border-color:transparent}.gb-evs-flat .gb-evi{border:0;border-block-end:1px solid var(--gb-line);border-radius:0;background:none;padding-inline:0}
.gb-evm{margin-block-start:.6rem}.gb-evm-t{margin:0;font-size:.85rem;text-transform:uppercase;letter-spacing:.1em;color:var(--gb-muted)}.gb-evl>.gb-evm:first-child{margin-block-start:0}
.gb-ev-hl .gb-evi[data-gb-next]{border-color:var(--gb-brand);box-shadow:var(--gb-shadow)}.gb-ev-hl .gb-evi[data-gb-next] .gb-evi-title{color:var(--gb-link)}
.gb-evl-cards.gb-evw-normal{max-width:64rem}.gb-evl-cards.gb-evw-narrow{max-width:44rem}.gb-evl-cards{grid-template-columns:repeat(var(--gb-evcols,2),minmax(0,1fr));align-items:stretch}.gb-evc-2{--gb-evcols:2}.gb-evc-3{--gb-evcols:3}.gb-evl-cards .gb-evm{grid-column:1/-1}.gb-evl-cards .gb-evi{flex-direction:column;align-items:flex-start;gap:.8rem}.gb-evl-cards .gb-evi-act{margin-inline-start:0;margin-block-start:auto}
.gb-evl-timeline{position:relative;gap:0;padding-inline-start:1.6rem}.gb-evl-timeline::before{content:"";position:absolute;inset-block:.4rem;inset-inline-start:.45rem;inline-size:2px;background:var(--gb-line)}.gb-evl-timeline .gb-evi{position:relative;border:0;background:none;padding-block:.8rem;padding-inline:0;border-radius:0}.gb-evl-timeline .gb-evi-dot{position:absolute;inset-inline-start:-1.6rem;inset-block-start:1.25rem;inline-size:.95rem;block-size:.95rem;border-radius:50%;background:var(--gb-brand);box-shadow:0 0 0 4px var(--gb-bg)}.gb-evl-timeline .gb-evm{padding-block:.5rem}.gb-evl-timeline.gb-evs-bordered .gb-evi,.gb-evl-timeline.gb-evs-soft .gb-evi{padding-inline:1rem;border-radius:var(--gb-radius);background:var(--gb-surface);margin-block:.35rem}
.gb-evl-table{gap:0}.gb-evl-table .gb-evi{display:grid;grid-template-columns:minmax(8rem,12rem) minmax(0,1fr) minmax(0,.7fr) auto;gap:1rem;border-radius:0;border-width:0 0 1px;background:none;padding-inline:.5rem}.gb-evl-table.gb-evs-bordered .gb-evi:nth-child(odd){background:var(--gb-surface)}.gb-evl-table .gb-evi-title{margin:0}.gb-evt-d{font-weight:600}.gb-evt-d .gb-meta{display:block;font-weight:400}.gb-evt-p{min-width:0}
@media(max-width:720px){.gb-evl-cards{grid-template-columns:1fr}.gb-evl-table .gb-evi{grid-template-columns:1fr;gap:.2rem}.gb-evi{flex-wrap:wrap}}`,
};

// ---- Event spotlight ----
const SpotSchema = Common.extend({
  eyebrow: z.string().default("Next event"), title: z.string().default("Annual community gathering"), titleLevel: lvl.default(2), date: DateStr.default("2027-05-21"), endDate: z.union([DateStr, z.literal("")]).default(""), time: asFormat(z.string(), "time-text").default("6:30 pm"),
  place: z.string().default("The Old Mill, Main Street"), text: z.string().default("An evening of talks, food and conversation. Everyone is welcome."), buttonLabel: z.string().default("Reserve a seat"), buttonUrl: z.string().default(""), buttonIcon: IconField, buttonIconPos: IconPosField, image: z.string().default(""),
});
export const eventSpotlight: SectionDef<typeof SpotSchema> = {
  type: "event-spotlight", label: "Event spotlight", category: "Events", pages: ["*"], schema: SpotSchema,
  render(s, ctx, id) {
    const range = s.endDate && validDate(s.endDate) && s.endDate > s.date ? `${fmt(s.date, { month: "long", day: "numeric" })} – ${fmt(s.endDate, { month: "long", day: "numeric", year: "numeric" })}` : fmt(s.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const d = ctx.dims(s.image); const img = s.image ? `<img class="gb-sp-img" src="${ctx.img(s.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : "";
    return wrap("event-spotlight", s, ctx, `<div class="gb-spot${img ? " gb-spot-img" : ""}"><div class="gb-spot-copy">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-spot-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p class="gb-spot-when">${tile(s.date)}<span>${esc(range)}${s.time ? `<br>${esc(s.time)}` : ""}${s.place ? `<br><span class="gb-muted">${esc(s.place)}</span>` : ""}</span></p>${s.text ? `<p${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${s.buttonLabel ? `<p>${button({ label: s.buttonLabel, url: s.buttonUrl, icon: s.buttonIcon, pos: s.buttonIconPos })}</p>` : ""}</div>${img}</div>`, id);
  },
  css: `${TILE_CSS}.gb-spot{display:grid;gap:2rem;align-items:center}.gb-spot-copy{min-width:0}.gb-spot-img{grid-template-columns:1.1fr 1fr}.gb-spot-title{margin:.25rem 0 1rem;font-size:calc(2rem*var(--gb-ts,1))}.gb-spot-when{display:flex;gap:1rem;align-items:center;margin:0 0 1rem}.gb-sp-img{display:block;width:100%;height:auto;border-radius:var(--gb-radius)}@media(max-width:720px){.gb-spot-img{grid-template-columns:1fr}}`,
};

// ---- Month calendar ----
const CalSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign, year: z.number().int().min(2000).max(2100).default(2027), month: z.number().int().min(1).max(12).default(3), weekStart: z.enum(["sunday", "monday"]).default("monday"),
  months: z.number().int().min(1).max(4).default(4).describe("How many months to flip through, starting with this one (1 = a single month, up to the current month plus 3 more)."),
  followToday: z.boolean().default(true).describe("Open on the visitor's current month and highlight today. The calendar then covers 12 months from the start month above; set that a little before today."),
  useSiteCalendar: z.boolean().default(true).describe("Also list the events from the Google Calendar set under Design → Events calendar (if there is one). A calendar entered in the box below is used instead."),
  googleCalendar: z.string().max(400).default("").describe("Optional. A public Google Calendar: its calendar ID (like name@gmail.com) or its 'Public address in iCal format' link. Its events are added to any listed here each time the theme is built or deployed."),
  holidays: z.enum(["theme", "on", "off"]).default("theme").describe("Tint US holidays and observances (from Google's US holidays calendar) so they stand out from your events. 'theme' follows Design → Events calendar. They are added each time the theme is built or deployed."),
  holidayDates: z.array(z.string().max(200)).max(400).default([]).describe(UNUSED),
  ...AddFields,
  eventAddLabel: ADD_EVENT_LABEL,
  events: z.array(z.string().max(1500)).max(400).default(["2027-03-12 | Community meetup", "2027-03-26 | Book club"]).describe("One per line: YYYY-MM-DD | Title | optional link | optional \"add to calendar\" link (filled in by itself for events from a Google Calendar)"),
});
export const calendarMonth: SectionDef<typeof CalSchema> = {
  type: "calendar-month", label: "Month calendar", category: "Events", pages: ["*"], schema: CalSchema,
  render(s, ctx, id) {
    const ev = new Map<string, { t: string; u: string; a: string }[]>();
    for (const line of s.events) { const [d, t, u, a] = line.split("|").map((x) => x.trim()); if (!d || !t || !validDate(d)) continue; ev.set(d, [...(ev.get(d) ?? []), { t, u: u ?? "", a: a ?? "" }]); }
    const hol = new Map<string, string[]>(); // US holidays, kept apart from the events
    for (const line of s.holidayDates) { const [d, ...t] = line.split("|").map((x) => x.trim()); const name = t.join(" | "); if (d && name && validDate(d)) hol.set(d, [...(hol.get(d) ?? []), name]); }
    const plus = (x: { t: string; a: string }) => addEventLink({ addUrl: x.a }, s.eventAddLabel, "gb-cal-add", { iconOnly: true, name: `${s.eventAddLabel}: ${x.t}` });
    const names = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2023, 0, 1 + ((i + (s.weekStart === "monday" ? 1 : 0)) % 7))));
    const th = names.map((d) => `<th scope="col"><abbr title="${esc(new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(d))}">${esc(new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(d))}</abbr></th>`).join("");
    const total = s.followToday && s.months > 1 ? 12 : s.months;
    const panel = (k: number) => {
      const y = s.year + Math.floor((s.month - 1 + k) / 12), m = ((s.month - 1 + k) % 12) + 1; const ym = `${y}-${String(m).padStart(2, "0")}`;
      const first = new Date(Date.UTC(y, m - 1, 1)); const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const lead = (first.getUTCDay() + (s.weekStart === "monday" ? 6 : 0)) % 7;
      const cells: string[] = []; for (let i = 0; i < lead; i++) cells.push(`<td class="gb-cal-off"></td>`);
      const listItems: string[] = [];
      for (let d = 1; d <= days; d++) { const key = `${ym}-${String(d).padStart(2, "0")}`; const e = ev.get(key) ?? [];
        const h = hol.get(key) ?? []; const cls = [e.length ? "gb-cal-has" : "", h.length ? "gb-cal-hol" : ""].filter(Boolean).join(" ");
        cells.push(`<td data-gb-d="${key}"${cls ? ` class="${cls}"` : ""}${h.length ? ` title="${esc(h.join(", "))}"` : ""}><span class="gb-cal-n">${d}</span>${h.length ? `<span class="gb-sr">${esc(h.join(", "))}</span><span class="gb-cal-hn" aria-hidden="true">${esc(h.join(", "))}</span>` : ""}${e.map((x) => `<span class="gb-cal-ev">${x.u ? `<a href="${url(x.u)}">${esc(x.t)}</a>` : esc(x.t)}${plus(x)}</span>`).join("")}</td>`);
        for (const n of h) listItems.push(`<li class="gb-cal-hl"><b>${d}</b> ${esc(n)}</li>`);
        for (const x of e) listItems.push(`<li><b>${d}</b> ${x.u ? `<a href="${url(x.u)}">${esc(x.t)}</a>` : esc(x.t)}${addEventLink({ addUrl: x.a }, s.eventAddLabel, "gb-cal-addl")}</li>`); }
      while (cells.length % 7) cells.push(`<td class="gb-cal-off"></td>`);
      const rows: string[] = []; for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join("")}</tr>`);
      const month = fmt(`${ym}-01`, { month: "long", year: "numeric" });
      const list = listItems.join("");
      const table = `<table class="gb-cal"><caption>${esc(month)}</caption><thead><tr>${th}</tr></thead><tbody>${rows.join("")}</tbody></table>${list ? `<ul class="gb-cal-list">${list}</ul>` : ""}`;
      return total === 1 ? table : `<div class="gb-cal-slide" role="group" aria-label="${esc(month)}" data-gb-m="${ym}"${k >= s.months ? " hidden" : ""}>${table}</div>`;
    };
    const panels = Array.from({ length: total }, (_, k) => panel(k)).join("");
    if (total === 1) return wrap("calendar-month", s, ctx, `${head(s, ctx)}<div data-gb-cal data-gb-n="1" data-gb-start="${s.year}-${s.month}"${s.followToday ? " data-gb-follow" : ""}>${panels}</div>${addToCalendar(s, ctx)}`, id);
    const bar = `<div class="gb-calc-bar" hidden><button class="gb-calc-btn" type="button" data-gb-cprev aria-label="${esc(ctx.t("Previous month"))}">‹</button><span class="gb-calc-label" aria-live="polite"></span><button class="gb-calc-btn" type="button" data-gb-cnext aria-label="${esc(ctx.t("Next month"))}">›</button></div>`;
    return wrap("calendar-month", s, ctx, `${head(s, ctx)}<div class="gb-calc" data-gb-cal data-gb-n="${s.months}" data-gb-start="${s.year}-${s.month}"${s.followToday ? " data-gb-follow" : ""}>${bar}<div class="gb-calc-track">${panels}</div><div class="gb-calc-dots" hidden></div></div>${addToCalendar(s, ctx)}`, id);
  },
  css: `${SUB_CSS}${ADD_EVENT_CSS}.gb-cal .gb-cal-ev .gb-btn.gb-evbtn.gb-cal-add{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;inline-size:1.2rem;block-size:1.2rem;min-block-size:0;min-inline-size:0;margin-block:-.1rem;margin-inline-start:.3rem;padding:0;border:0;border-radius:50%;vertical-align:middle;font-size:.75rem;line-height:1;background:var(--gb-on-brand);color:var(--gb-brand);transform:none;box-shadow:none}.gb-cal .gb-cal-ev .gb-btn.gb-evbtn.gb-cal-add .gb-ico{inline-size:.8rem;block-size:.8rem;margin:0;vertical-align:baseline}.gb-cal .gb-cal-ev .gb-btn.gb-evbtn.gb-cal-add:hover{transform:none;box-shadow:none;filter:brightness(.92);background:var(--gb-on-brand);color:var(--gb-brand)}.gb-cal .gb-cal-ev .gb-btn.gb-evbtn.gb-cal-add:focus-visible{outline:2px solid var(--gb-on-brand);outline-offset:2px}.gb-btn.gb-cal-addl{margin-block:0 0;margin-inline-start:.6rem;min-block-size:2.75rem}.gb-cal{width:100%;border-collapse:collapse;table-layout:fixed}.gb-calc-bar:not([hidden])~.gb-calc-track .gb-cal caption{position:absolute;inline-size:1px;block-size:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;padding:0}.gb-cal caption{font-family:var(--gb-font-h);font-size:1.3rem;font-weight:700;padding-bottom:.75rem;text-align:start}.gb-cal th{padding:.4rem;font-size:.8rem;color:var(--gb-muted);text-transform:uppercase}.gb-cal abbr{text-decoration:none}.gb-cal td{height:5.5rem;vertical-align:top;padding:.35rem;border:1px solid var(--gb-line);font-size:.85rem;overflow:hidden}.gb-cal-off{background:var(--gb-surface);opacity:.5}.gb-cal-has{background:var(--gb-surface)}.gb-cal-n{display:block;font-weight:600;margin-bottom:.2rem}.gb-cal-ev{display:block;padding:.1rem .35rem;margin-top:.15rem;border-radius:4px;background:var(--gb-brand);color:var(--gb-on-brand);font-size:.75rem;line-height:1.3}.gb-cal-ev a{color:inherit;text-decoration:none}.gb-cal-list{display:none;list-style:none;margin:1rem 0 0;padding:0}.gb-cal-list li{padding:.35rem 0;border-bottom:1px solid var(--gb-line)}.gb-cal-list b{display:inline-block;min-width:2rem}
.gb-calc{min-width:0}.gb-calc-track{position:relative;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:thin;overscroll-behavior-x:contain}.gb-cal-slide{flex:0 0 100%;min-width:0;scroll-snap-align:start}.gb-cal-slide[hidden]{display:none}
.gb-calc-bar{display:flex;align-items:center;justify-content:space-between;gap:1rem;margin-block-end:.5rem}.gb-calc-bar[hidden]{display:none}.gb-calc-label{font-family:var(--gb-font-h);font-weight:700;font-size:1.1rem}.gb-calc-btn{width:2.5rem;height:2.5rem;border:1px solid var(--gb-line);border-radius:50%;background:var(--gb-surface);color:var(--gb-text);font-size:1.2rem;line-height:1;cursor:pointer}.gb-calc-btn:disabled{opacity:.35;cursor:default}.gb-calc-btn:not(:disabled):hover{border-color:var(--gb-brand)}
.gb-calc-dots{display:flex;justify-content:center;gap:.1rem;margin-block-start:.75rem}.gb-calc-dots[hidden]{display:none}.gb-calc-dot{display:grid;place-items:center;width:1.5rem;height:1.5rem;padding:0;border:0;background:none;cursor:pointer}.gb-calc-dot::after{content:"";width:.6rem;height:.6rem;border-radius:50%;background:var(--gb-line)}.gb-calc-dot[aria-current="true"]::after{background:var(--gb-brand)}
.gb-cal-hol{background:color-mix(in srgb,var(--gb-brand) 10%,var(--gb-bg))}.gb-cal-hn{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.7rem;line-height:1.3;color:var(--gb-muted)}.gb-cal-hl{color:var(--gb-muted)}
.gb-cal-today{background:color-mix(in srgb,var(--gb-brand) 12%,var(--gb-bg));box-shadow:inset 0 0 0 2px var(--gb-brand)}.gb-cal-today .gb-cal-n{display:inline-grid;place-items:center;min-width:1.7em;height:1.7em;padding-inline:.2em;border-radius:1em;background:var(--gb-brand);color:var(--gb-on-brand)}
@media(max-width:720px){.gb-cal td{height:3rem;padding:.2rem;font-size:.75rem}.gb-cal-ev,.gb-cal-hn{display:none}.gb-cal-has .gb-cal-n{color:var(--gb-link)}.gb-cal-has .gb-cal-n::after{content:"•";margin-inline-start:.15rem}.gb-cal-list{display:block}}`,
};

// ---- Schedule / programme ----
const ScheduleSchema = Common.extend({
  title: z.string().default("Programme"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ day: z.string().max(60).default(""), time: asFormat(z.string().max(30), "time-text"), title: z.string(), speaker: z.string().max(80).default(""), room: z.string().max(60).default("") })).max(60)
    .default([{ day: "Saturday", time: "9:00", title: "Doors open", speaker: "", room: "" }, { day: "Saturday", time: "10:00", title: "Opening talk", speaker: "Alex Rivera", room: "Main hall" }, { day: "Sunday", time: "11:00", title: "Workshops", speaker: "", room: "Rooms 1–3" }]),
});
export const schedule: SectionDef<typeof ScheduleSchema> = {
  type: "schedule", label: "Schedule", category: "Events", pages: ["*"], schema: ScheduleSchema,
  render(s, ctx, id) {
    const groups: { day: string; rows: typeof s.items }[] = [];
    for (const r of s.items) { const g = groups[groups.length - 1]; if (g && g.day === r.day) g.rows.push(r); else groups.push({ day: r.day, rows: [r] }); }
    const out = groups.map((g) => `<div class="gb-sch-day">${g.day ? `<h3>${esc(g.day)}</h3>` : ""}<ol class="gb-sch">${g.rows.map((r) => `<li class="gb-sch-row"><span class="gb-sch-time">${esc(r.time)}</span><span class="gb-sch-what"><b>${esc(r.title)}</b>${r.speaker || r.room ? `<span class="gb-muted">${[r.speaker, r.room].filter(Boolean).map(esc).join(" · ")}</span>` : ""}</span></li>`).join("")}</ol></div>`).join("");
    return wrap("schedule", s, ctx, `${head(s, ctx)}<div class="gb-sch-wrap">${out}</div>`, id);
  },
  css: `.gb-sch-wrap{max-width:44rem;margin:0 auto;display:grid;gap:2rem}.gb-sch-day h3{margin:0 0 .75rem;color:var(--gb-link)}.gb-sch{list-style:none;margin:0;padding:0}.gb-sch-row{display:flex;gap:1.25rem;padding:.75rem 0;border-bottom:1px solid var(--gb-line)}.gb-sch-time{flex:0 0 5.5rem;font-weight:600;font-variant-numeric:tabular-nums}.gb-sch-what{display:flex;flex-direction:column}`,
};

// ---- Countdown ----
const CountdownSchema = Common.extend({
  title: z.string().default("Doors open in"), titleLevel: lvl.default(2), headAlign: HeadAlign, date: DateStr.default("2027-05-21"), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM, 24-hour").default("18:30"),
  doneText: z.string().default("We're live!"), buttonLabel: z.string().default(""), buttonUrl: z.string().default(""), buttonIcon: IconField, buttonIconPos: IconPosField,
});
export const countdown: SectionDef<typeof CountdownSchema> = {
  type: "countdown", label: "Countdown", category: "Events", pages: ["*"], schema: CountdownSchema,
  render(s, ctx, id) {
    const cell = (k: string) => `<div class="gb-cd-cell"><span class="gb-cd-n" data-gb-cd="${k}">–</span><span class="gb-cd-l">${esc(ctx.t(k))}</span></div>`;
    return wrap("countdown", s, ctx, `${head(s, ctx)}<div class="gb-cd" data-gb-countdown="${esc(s.date)}T${esc(s.time)}:00" data-done="${esc(s.doneText)}" role="timer" aria-label="${esc(s.title)}">${cell("Days")}${cell("Hours")}${cell("Minutes")}${cell("Seconds")}</div><p class="gb-meta gb-align-center"><time datetime="${esc(s.date)}T${esc(s.time)}">${esc(fmt(s.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }))}, ${esc(s.time)}</time></p>${s.buttonLabel ? `<p class="gb-align-center">${button({ label: s.buttonLabel, url: s.buttonUrl, icon: s.buttonIcon, pos: s.buttonIconPos })}</p>` : ""}`, id);
  },
  css: `.gb-cd{display:flex;gap:1rem;justify-content:center;flex-wrap:wrap}.gb-cd-cell{display:flex;flex-direction:column;align-items:center;min-width:5rem;padding:.9rem 1rem;border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-cd-n{font-family:var(--gb-font-h);font-size:calc(2.4rem*var(--gb-ts,1));font-weight:700;font-variant-numeric:tabular-nums;line-height:1}.gb-cd-l{font-size:.8rem;color:var(--gb-muted);text-transform:uppercase;letter-spacing:.08em;margin-top:.3rem}.gb-cd-done{font-family:var(--gb-font-h);font-size:2rem;font-weight:700}`,
};

// ---- Speakers ----
const SpeakersSchema = Common.extend({
  title: z.string().default("Speakers"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ photo: z.string().default(""), name: z.string(), role: z.string().max(80).default(""), talk: z.string().max(120).default(""), link: z.string().default("") })).min(1).max(24)
    .default([{ photo: "", name: "Alex Rivera", role: "Editor", talk: "Writing in public", link: "" }, { photo: "", name: "Sam Lee", role: "Designer", talk: "Calm interfaces", link: "" }, { photo: "", name: "Priya N.", role: "Founder", talk: "Small teams", link: "" }]),
});
export const speakers: SectionDef<typeof SpeakersSchema> = {
  type: "speakers", label: "Speakers", category: "Events", pages: ["*"], schema: SpeakersSchema,
  render(s, ctx, id) {
    const li = s.items.map((p) => { const nm = p.link ? `<a href="${url(p.link)}">${esc(p.name)}</a>` : esc(p.name); return `<li class="gb-spk">${p.photo ? `<img class="gb-spk-img" src="${ctx.img(p.photo)}" alt="" width="112" height="112" loading="lazy">` : `<span class="gb-spk-img gb-spk-ph" aria-hidden="true">${esc(initials(p.name))}</span>`}<b class="gb-spk-name">${nm}</b>${p.role ? `<span class="gb-muted">${esc(p.role)}</span>` : ""}${p.talk ? `<span class="gb-spk-talk">${esc(p.talk)}</span>` : ""}</li>`; }).join("");
    return wrap("speakers", s, ctx, `${head(s, ctx)}<ul class="gb-spks">${li}</ul>`, id);
  },
  css: `.gb-spks{list-style:none;margin:0;padding:0;display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr))}.gb-spk{display:flex;flex-direction:column;align-items:center;text-align:center;gap:.25rem}.gb-spk-img{width:112px;height:112px;border-radius:50%;object-fit:cover;margin-bottom:.5rem}.gb-spk-ph{display:inline-grid;place-items:center;background:var(--gb-brand);color:var(--gb-on-brand);font-weight:700;font-size:1.6rem}.gb-spk-name a{color:var(--gb-text);text-decoration:none}.gb-spk-name a:hover{color:var(--gb-link)}.gb-spk-talk{margin-top:.3rem;font-style:italic}`,
};

// ---- Venue ----
const VenueSchema = Common.extend({
  title: z.string().default("Venue"), titleLevel: lvl.default(2), name: z.string().default("The Old Mill"), address: z.string().default("1 Mill Lane\nSpringfield"), directionsLabel: z.string().default("Get directions"), directionsUrl: z.string().default(""), directionsIcon: IconField.default("map-pin"), directionsIconPos: IconPosField,
  notes: z.array(z.string().max(200)).max(8).default(["Parking: free on site", "Transit: bus 12 stops outside", "Step-free access throughout"]), image: z.string().default(""),
});
export const venue: SectionDef<typeof VenueSchema> = {
  type: "venue", label: "Venue & directions", category: "Events", pages: ["*"], schema: VenueSchema,
  render(s, ctx, id) {
    const d = ctx.dims(s.image); const img = s.image ? `<img class="gb-ven-img" src="${ctx.img(s.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : "";
    return wrap("venue", s, ctx, `<div class="gb-ven${img ? " gb-ven-has-img" : ""}"><div><h${s.titleLevel} class="gb-ven-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p class="gb-ven-name"><b>${esc(s.name)}</b></p><address>${esc(s.address).replace(/\r?\n/g, "<br>")}</address>${s.notes.length ? `<ul class="gb-ven-notes">${s.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}${s.directionsUrl ? `<p>${button({ label: s.directionsLabel, url: s.directionsUrl, icon: s.directionsIcon, pos: s.directionsIconPos })}</p>` : ""}</div>${img}</div>`, id);
  },
  css: `.gb-ven{display:grid;gap:2rem;align-items:center}.gb-ven:not(.gb-ven-has-img){max-width:36rem;margin-inline:auto}.gb-ven-has-img{grid-template-columns:1fr 1fr}.gb-ven-title{margin:0 0 .75rem;font-size:calc(1.8rem*var(--gb-ts,1))}.gb-ven-name{margin:0}.gb-ven address{font-style:normal;color:var(--gb-muted)}.gb-ven-notes{margin:1rem 0;padding-inline-start:1.2rem}.gb-ven-img{display:block;width:100%;height:auto;border-radius:var(--gb-radius)}@media(max-width:720px){.gb-ven-has-img{grid-template-columns:1fr}}`,
};

// ---- RSVP (a form; submissions are managed in Forms like any other) ----
const RsvpSchema = Common.extend({
  ...SpamFields, formId: z.string().default(""), title: z.string().default("RSVP"), titleLevel: lvl.default(2), text: z.string().default("Let us know you're coming so we can plan seating and food."),
  fields: FormFields.min(1).max(20).default([{ label: "Name", type: "text", required: true, placeholder: "", options: [] }, { label: "Email", type: "email", required: true, placeholder: "you@example.com", options: [] }, { label: "Guests", type: "select", required: false, placeholder: "", options: ["Just me", "2", "3", "4+"] }, { label: "Dietary needs", type: "text", required: false, placeholder: "", options: [] }]),
  submitLabel: z.string().default("Reserve my spot"), submitIcon: IconField, submitIconPos: IconPosField, successMessage: z.string().default("You're on the list — see you there!"), redirectUrl: z.string().default(""),
});
export const rsvp: SectionDef<typeof RsvpSchema> = {
  type: "rsvp", label: "RSVP form", category: "Events", pages: ["*"], needsEndpoint: true, schema: RsvpSchema,
  render(s, ctx, id) {
    return wrap("rsvp", s, ctx, `<div class="gb-rsvp"><h${s.titleLevel} class="gb-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${formMarkup(ctx, s, s.fields)}</div>`, id);
  },
  css: `.gb-rsvp{max-width:36rem;margin-inline:auto}.gb-rsvp .gb-lead{margin-inline:0}`,
};

export const EVENT_SECTIONS = [eventList, eventSpotlight, calendarMonth, schedule, countdown, speakers, venue, rsvp];
