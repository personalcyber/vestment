import { z } from "zod";
import { esc, url } from "../util.ts";
import { F, button } from "./helpers.ts";

export const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);
/** An eyebrow line above, and a sentence under, a section's title; and where the three sit. Sections that show a title can spread this into their settings. */
export const SecHead = {
  eyebrow: z.string().max(60).default("").describe("A small line above the title."),
  subtitle: z.string().max(300).default("").describe("A sentence under the title."),
  headAlign: z.enum(["theme", "start", "center"]).default("theme").describe("Where the title, eyebrow and sentence sit. theme: as set in Design → Title alignment."),
};
/** The per-section title alignment setting: "theme" follows Design → Title alignment, or start / centre it here. */
export const HeadAlign = z.enum(["theme", "start", "center"]).default("theme").describe("Where the title (and any eyebrow and sentence) sits. theme: as set in Design → Title alignment.");
/** Resolve a section's alignment setting against the design's: "theme" (or unset) follows the design, and the older "left" means "start". */
export const alignOf = (v: unknown, ctx: { design: { titleAlign?: string } }): "start" | "center" => (v === "start" || v === "left" ? "start" : v === "center" ? "center" : ctx.design.titleAlign === "start" ? "start" : "center");
/** A section's heading: title, plus the eyebrow and sentence when the section has them. */
export const head = (s: any, ctx: any, align?: string) => {
  const al = align ?? alignOf(s.headAlign, ctx); if (!s.title && !s.eyebrow && !s.subtitle) return "";
  const title = s.title ? `<h${s.titleLevel} class="gb-title gb-align-${al}"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>` : "";
  if (!s.eyebrow && !s.subtitle) return title;
  return `<div class="gb-sh gb-align-${al}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}${title}${s.subtitle ? `<p class="gb-sub"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}</div>`;
};
/** A calendar date, "YYYY-MM-DD". */
/** A tag in a tag summary is shown only when it is public and has at least one post (Ghost's tag list also returns empty tags, and internal ones in some contexts). Needs include="count.posts" on the {{#get "tags"}}. */
export const tagShown = (inner: string): string => `{{#if count.posts}}{{#match visibility "internal"}}{{else}}${inner}{{/match}}{{/if}}`;
/** Mark a text field as holding a date or time the editor should offer a picker for (the stored value is still plain text). Apply it last, just before `.default()`. */
export const asFormat = <T extends z.ZodTypeAny>(t: T, format: "time-text" | "date-text"): T => { (t as any)._def.gbFormat = format; return t; };
export const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
/** Format a date in UTC so the build machine's time zone never shifts it. English month names (visitor-facing text is set in the Strings dialog). */
export const fmt = (d: string, o: Intl.DateTimeFormatOptions) => (validDate(d) ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(new Date(`${d}T00:00:00Z`)) : d);
export const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";
/** The "date tile" (month over day) used by event lists. */
export const tile = (d: string) => `<time class="gb-tile" datetime="${esc(d)}"><span class="gb-tile-m">${esc(fmt(d, { month: "short" }))}</span><span class="gb-tile-d">${esc(fmt(d, { day: "numeric" }))}</span></time>`;
export const TILE_CSS = `.gb-tile{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;min-width:4rem;padding:.5rem .6rem;border-radius:var(--gb-radius);background:var(--gb-brand);color:var(--gb-on-brand);line-height:1.1;flex:none}.gb-tile-m{font-size:.75rem;text-transform:uppercase;letter-spacing:.08em}.gb-tile-d{font-size:1.6rem;font-weight:700;font-family:var(--gb-font-h)}`;

/** FAQPage structured data (FR-SEO-08). Built with JSON.stringify so it is always valid JSON; "<" and Handlebars "{{" are neutralised so text can never close the script tag or inject a template expression. */
export const faqLd = (items: { q: string; a: string }[]): string => {
  const json = JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.filter((i) => i.q.trim() && i.a.trim()).map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })) })
    .replace(/</g, "\\u003c").replace(/\{\{/g, "{\\u007b").replace(new RegExp(String.fromCharCode(0x2028), "g"), "\\u2028").replace(new RegExp(String.fromCharCode(0x2029), "g"), "\\u2029");
  return items.length ? `<script type="application/ld+json">${json}</script>` : "";
};

/** The main tag as a pill painted with the colour set for that tag in Ghost (and, optionally, its image as a small icon). Use inside a post context. */
export const tagPill = (icon: boolean, cls = ""): string => `{{#primary_tag}}{{#match visibility "internal"}}{{else}}<a class="gb-tagpill${icon ? " gb-tagpill-i" : ""}${cls ? " " + cls : ""}" href="{{url}}"{{#if accent_color}} style="--gb-tag:{{accent_color}}"{{/if}}>${icon ? `{{#if feature_image}}<img src="{{feature_image}}" alt="" width="18" height="18" loading="lazy">{{/if}}` : ""}{{name}}</a>{{/match}}{{/primary_tag}}`;

/** Card picture position for a section: "theme" follows the design system. */
export const CardImg = z.enum(["theme", "top", "left", "right", "cover"]).default("theme").describe("Where the picture sits on each card: top, left, right, or cover (picture behind the text). “theme” follows the Design system setting.");
export const ciClass = (s: { cardImage?: string }, ctx: { design: { cardImage?: string } }) => `gb-ci-${s.cardImage && s.cardImage !== "theme" ? s.cardImage : ctx.design.cardImage ?? "top"}`;

/** Post filters shared by every section that lists posts. Slugs are the address part of a tag or author (lowercase letters, numbers, dashes). */
const Slug = (what: string) => z.string().regex(/^[a-z0-9-]*$/, "A slug: lowercase letters, numbers and dashes").max(80).default("").describe(what);
export const FeaturedOnly = z.boolean().default(false).describe("Only posts marked Featured in Ghost.");
export const TagFilter = Slug("Only posts with this tag. Use the tag's slug (the last part of its address, e.g. news). Leave empty for all tags.");
export const AuthorFilter = Slug("Only posts by this author. Use the author's slug (the last part of their address, e.g. alex). Leave empty for all authors.");
/** Ghost filter (NQL) for the chosen post filters, e.g. "featured:true+tag:news+authors:alex" (Ghost wants the plural for authors). Empty when nothing is chosen. */
export const postFilter = (s: { featuredOnly?: boolean; tag?: string; author?: string }, extra: string[] = []): string =>
  [...(s.featuredOnly ? ["featured:true"] : []), ...(s.tag ? [`tag:${s.tag}`] : []), ...(s.author ? [`authors:${s.author}`] : []), ...extra].join("+");

/** Ghost resizes pictures it hosts: ask for a few widths as WebP so phones don't download a 2000px original. (Pictures hosted elsewhere come back unchanged.) */
export const responsiveSrc = (field: string, sizes: string, base: "s" | "m" | "l" | "xl" = "m"): string =>
  `src="{{img_url ${field} size="${base}"}}" srcset="${([["s", 300], ["m", 600], ["l", 1000], ["xl", 2000]] as const).map(([n, w]) => `{{img_url ${field} size="${n}" format="webp"}} ${w}w`).join(", ")}" sizes="${sizes}"`;

/** The words and the link for "add this event to my calendar". Events that come from a Google Calendar get the link on their own; a hand-typed event can carry one in its `addUrl`. Empty label = off. */
export const ADD_EVENT_LABEL = z.string().max(40).default("Add to calendar").describe("The words on each event's \"add to my calendar\" link. Events that come from your Google Calendar get the link automatically. Leave empty to hide it.");
export const ADD_EVENT_URL = z.string().max(1500).default("").describe("Optional. A link that adds this event to a calendar. Filled in by itself for events that come from a Google Calendar.");
/** The "add this event to my calendar" button: a compact outline button with a calendar icon. `name` (icon-only use) is what a screen reader hears, so each button says which event it adds. */
export const addEventLink = (e: { addUrl?: string }, label: string, cls: string, o: { iconOnly?: boolean; name?: string } = {}): string =>
  label && e.addUrl ? button({ label: o.iconOnly ? o.name ?? label : label, url: e.addUrl, ghost: true, icon: "calendar-plus", pos: o.iconOnly ? "only" : undefined, cls: `gb-evbtn ${cls}`, extra: `target="_blank" rel="noopener noreferrer"${o.iconOnly ? ` title="${esc(label)}"` : ""}` }) : "";
export const ADD_EVENT_CSS = ".gb-btn.gb-evbtn{margin-block-start:.5rem;padding-block:.3rem;padding-inline:.85rem;min-block-size:2.75rem;font-size:.85rem}.gb-btn.gb-evbtn.gb-btn-only{padding-inline:.6rem}";
