import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, IconField, IconPosField, embedFrame } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, HeadAlign } from "./kit.ts";

// ---- Opening hours ----
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const HoursSchema = Common.extend({
  title: z.string().default("Opening hours"), titleLevel: lvl.default(2), headAlign: HeadAlign, note: z.string().default(""),
  items: z.array(z.string().max(60)).length(7).default(["Closed", "9:00 – 17:00", "9:00 – 17:00", "9:00 – 17:00", "9:00 – 17:00", "9:00 – 17:00", "10:00 – 14:00"]).describe("Sunday first"),
});
export const openingHours: SectionDef<typeof HoursSchema> = {
  type: "opening-hours", label: "Opening hours", category: "Info", pages: ["*"], schema: HoursSchema,
  render(s, ctx, id) {
    const order = [1, 2, 3, 4, 5, 6, 0];
    return wrap("opening-hours", s, ctx, `${head(s, ctx)}<table class="gb-oh" data-gb-hours><tbody>${order.map((d) => `<tr data-gb-dow="${d}"><th scope="row">${DAYS[d]}</th><td>${esc(s.items[d])}</td></tr>`).join("")}</tbody></table>${s.note ? `<p class="gb-muted gb-align-center"${F(ctx, "note")}>${esc(s.note)}</p>` : ""}`, id);
  },
  css: `.gb-oh{width:100%;max-width:28rem;margin:0 auto;border-collapse:collapse}.gb-oh th,.gb-oh td{padding:.6rem .8rem;text-align:start;border-bottom:1px solid var(--gb-line)}.gb-oh th{font-weight:600}.gb-oh .gb-today{background:var(--gb-surface);color:var(--gb-link);font-weight:700}`,
};

// ---- Directory with filter ----
const DirSchema = Common.extend({
  title: z.string().default("Directory"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ name: z.string(), category: z.string().max(40).default(""), text: z.string().max(300).default(""), url: z.string().default("") })).min(1).max(100)
    .default([{ name: "Green Grocer", category: "Food", text: "Local produce, open daily.", url: "" }, { name: "Page Turner Books", category: "Shops", text: "Independent bookshop.", url: "" }, { name: "Mill Café", category: "Food", text: "Coffee and cake.", url: "" }]),
});
export const directory: SectionDef<typeof DirSchema> = {
  type: "directory", label: "Directory (filterable)", category: "Info", pages: ["*"], schema: DirSchema,
  render(s, ctx, id) {
    const key = `gb-dir-${esc(id ?? "x")}`;
    const li = s.items.map((i) => `<li class="gb-card gb-dir-i" data-gb-text="${esc(`${i.name} ${i.category} ${i.text}`.toLowerCase())}"><h3 class="gb-dir-name">${i.url ? `<a href="${url(i.url)}">${esc(i.name)}</a>` : esc(i.name)}</h3>${i.category ? `<span class="gb-badge">${esc(i.category)}</span>` : ""}${i.text ? `<p class="gb-muted">${esc(i.text)}</p>` : ""}</li>`).join("");
    return wrap("directory", s, ctx, `${head(s, ctx)}<div data-gb-dir><label class="gb-sr" for="${key}">${esc(ctx.t("Filter"))}</label><input class="gb-dir-q" id="${key}" type="search" placeholder="${esc(ctx.t("Filter"))}…" autocomplete="off"><ul class="gb-dir">${li}</ul><p class="gb-dir-none gb-align-center" hidden>${esc(ctx.t("No matches"))}</p></div>`, id);
  },
  css: `.gb-dir-q{display:block;width:100%;max-width:28rem;margin:0 auto 1.5rem;font:inherit;padding:.65rem .9rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-bg);color:var(--gb-text)}.gb-dir{list-style:none;margin:0;padding:0;display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}.gb-dir-i[hidden],.gb-dir-none[hidden]{display:none}.gb-dir-name{margin:0 0 .4rem;font-size:1.05rem}.gb-dir-name a{color:var(--gb-text);text-decoration:none}.gb-dir-name a:hover{color:var(--gb-link)}.gb-dir-i p{margin:.5rem 0 0}.gb-dir-none{color:var(--gb-muted)}`,
};

// ---- Glossary ----
const GlossSchema = Common.extend({
  title: z.string().default("Glossary"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ term: z.string().max(80), definition: z.string().max(500) })).min(1).max(120)
    .default([{ term: "Allotment", definition: "A plot of land rented for growing food." }, { term: "Mulch", definition: "A layer of material spread on soil to keep moisture in." }, { term: "Compost", definition: "Decomposed organic matter used to feed soil." }]),
});
export const glossary: SectionDef<typeof GlossSchema> = {
  type: "glossary", label: "Glossary (A–Z)", category: "Info", pages: ["*"], schema: GlossSchema,
  render(s, ctx, id) {
    const p = `gl-${esc(id ?? "x")}`; const sorted = [...s.items].sort((a, b) => a.term.localeCompare(b.term, "en", { sensitivity: "base" }));
    const letters = new Map<string, typeof sorted>(); for (const i of sorted) { const l = (i.term.trim()[0] ?? "#").toUpperCase(); letters.set(l, [...(letters.get(l) ?? []), i]); }
    const nav = [...letters.keys()].map((l) => `<a href="#${p}-${encodeURIComponent(l)}">${esc(l)}</a>`).join("");
    const body = [...letters.entries()].map(([l, es]) => `<section class="gb-gl-sec"><h3 id="${p}-${encodeURIComponent(l)}" class="gb-gl-letter">${esc(l)}</h3><dl>${es.map((e) => `<dt>${esc(e.term)}</dt><dd>${esc(e.definition)}</dd>`).join("")}</dl></section>`).join("");
    return wrap("glossary", s, ctx, `${head(s, ctx)}<nav class="gb-gl-nav" aria-label="A–Z">${nav}</nav>${body}`, id);
  },
  css: `.gb-gl-nav{display:flex;flex-wrap:wrap;gap:.4rem;justify-content:center;margin-bottom:1.5rem}.gb-gl-nav a{display:inline-grid;place-items:center;min-width:2rem;height:2rem;border:1px solid var(--gb-line);border-radius:6px;color:var(--gb-text);text-decoration:none;font-weight:600}.gb-gl-nav a:hover{border-color:var(--gb-brand);color:var(--gb-link)}.gb-gl-sec{max-width:44rem;margin:0 auto 1.5rem}.gb-gl-letter{margin:0 0 .5rem;color:var(--gb-link);border-bottom:1px solid var(--gb-line)}.gb-gl-sec dt{font-weight:700;margin-top:.75rem}.gb-gl-sec dd{margin:.15rem 0 0;color:var(--gb-muted)}`,
};

// ---- Downloads ----
const DlSchema = Common.extend({
  title: z.string().default("Downloads"), titleLevel: lvl.default(2), headAlign: HeadAlign, buttonLabel: z.string().default("Download"), buttonIcon: IconField.default("download"), buttonIconPos: IconPosField,
  items: z.array(z.object({ title: z.string(), text: z.string().max(300).default(""), url: z.string().default(""), kind: z.string().max(10).default("PDF"), size: z.string().max(20).default("") })).min(1).max(30)
    .default([{ title: "Membership form", text: "Print and bring to the next meeting.", url: "", kind: "PDF", size: "120 KB" }, { title: "Annual report", text: "Last year in numbers.", url: "", kind: "PDF", size: "2.1 MB" }]),
});
export const downloads: SectionDef<typeof DlSchema> = {
  type: "downloads", label: "Downloads", category: "Info", pages: ["*"], schema: DlSchema,
  render(s, ctx, id) {
    const li = s.items.map((i) => `<li class="gb-dl"><span class="gb-dl-kind gb-badge" aria-hidden="true">${esc(i.kind)}</span><div class="gb-dl-body"><b>${esc(i.title)}</b>${i.text ? `<span class="gb-muted">${esc(i.text)}</span>` : ""}${i.size ? `<span class="gb-meta">${esc(i.kind)} · ${esc(i.size)}</span>` : ""}</div>${i.url ? `${button({ label: s.buttonLabel, url: i.url, ghost: true, icon: s.buttonIcon, pos: s.buttonIconPos, extra: "download" })}` : ""}</li>`).join("");
    return wrap("downloads", s, ctx, `${head(s, ctx)}<ul class="gb-dls">${li}</ul>`, id);
  },
  css: `.gb-dls{list-style:none;margin:0 auto;padding:0;max-width:44rem;display:grid;gap:.75rem}.gb-dl{display:flex;gap:1rem;align-items:center;padding:.9rem 1.1rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius)}.gb-dl-body{display:flex;flex-direction:column;flex:1;min-width:0}.gb-dl-kind{min-width:3rem;text-align:center}@media(max-width:720px){.gb-dl{flex-wrap:wrap}}`,
};

// ---- Quick facts ----
const FactsSchema = Common.extend({
  title: z.string().default("At a glance"), titleLevel: lvl.default(2),
  items: z.array(z.object({ label: z.string().max(60), value: z.string().max(160) })).min(1).max(16).default([{ label: "Founded", value: "1987" }, { label: "Members", value: "240" }, { label: "Meets", value: "First Friday of the month" }]),
});
export const quickFacts: SectionDef<typeof FactsSchema> = {
  type: "quick-facts", label: "Quick facts", category: "Info", pages: ["*"], schema: FactsSchema,
  render(s, ctx, id) {
    return wrap("quick-facts", s, ctx, `<div class="gb-qf"><h${s.titleLevel} class="gb-qf-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><dl>${s.items.map((i) => `<div class="gb-qf-row"><dt>${esc(i.label)}</dt><dd>${esc(i.value)}</dd></div>`).join("")}</dl></div>`, id);
  },
  css: `.gb-qf{max-width:36rem;margin:0 auto;padding:1.25rem 1.5rem;background:var(--gb-surface);border-radius:var(--gb-radius)}.gb-qf-title{margin:0 0 .75rem;font-size:1.2rem}.gb-qf dl{margin:0}.gb-qf-row{display:flex;gap:1rem;justify-content:space-between;padding:.55rem 0;border-bottom:1px solid var(--gb-line)}.gb-qf-row:last-child{border-bottom:0}.gb-qf dt{font-weight:600}.gb-qf dd{margin:0;text-align:end;color:var(--gb-muted)}`,
};

// ---- Map (OpenStreetMap embed) ----
const MapSchema = Common.extend({
  title: z.string().default("Find us"), titleLevel: lvl.default(2), headAlign: HeadAlign, lat: z.number().min(-85).max(85).default(51.5014), lon: z.number().min(-180).max(180).default(-0.1419), zoom: z.number().int().min(3).max(18).default(15),
  height: z.enum(["small", "medium", "large"]).default("medium"), linkLabel: z.string().default("View larger map"),
});
export const map: SectionDef<typeof MapSchema> = {
  type: "map", label: "Map", category: "Info", pages: ["*"], schema: MapSchema,
  render(s, ctx, id) {
    const lonSpan = (360 / 2 ** s.zoom) * 2.3, latSpan = lonSpan * 0.55; const bbox = [s.lon - lonSpan / 2, s.lat - latSpan / 2, s.lon + lonSpan / 2, s.lat + latSpan / 2].map((n) => n.toFixed(5)).join("%2C");
    const embed = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${s.lat.toFixed(5)}%2C${s.lon.toFixed(5)}`;
    const big = `https://www.openstreetmap.org/?mlat=${s.lat.toFixed(5)}&mlon=${s.lon.toFixed(5)}#map=${s.zoom}/${s.lat.toFixed(5)}/${s.lon.toFixed(5)}`;
    return wrap("map", s, ctx, `${head(s, ctx)}<div class="gb-map gb-map-${s.height}">${embedFrame(ctx, { src: embed, title: s.title || "Map" })}</div>${s.linkLabel ? `<p class="gb-align-center"><a href="${esc(big)}" rel="noopener">${esc(s.linkLabel)}</a></p>` : ""}`, id);
  },
  css: `.gb-map{border-radius:var(--gb-radius);overflow:hidden;border:1px solid var(--gb-line)}.gb-map iframe{display:block;width:100%;height:100%;border:0}.gb-map-small{height:16rem}.gb-map-medium{height:24rem}.gb-map-large{height:34rem}`,
};

export const INFO_SECTIONS = [openingHours, directory, glossary, downloads, quickFacts, map];
