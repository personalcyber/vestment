import { z } from "zod";

export const PAGE_TYPES = ["home", "posts", "post", "page", "tag", "author", "error"] as const;
export type PageType = (typeof PAGE_TYPES)[number];
/** Ghost template file for each page type. */
export const PAGE_TEMPLATE: Record<PageType, string> = {
  home: "home.hbs", posts: "index.hbs", post: "post.hbs", page: "page.hbs",
  tag: "tag.hbs", author: "author.hbs", error: "error.hbs",
};

const fontStack = z.string().max(120).regex(/^[^{};<>\\@]*$/, "Not a valid font list");
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb");

import { ThemeBrief } from "./brief.ts";
export const DesignSystem = z.object({
  brand: hex.default("#4f46e5"),
  bg: hex.default("#ffffff"),
  text: hex.default("#111827"),
  muted: hex.default("#5f6672"),
  surface: hex.default("#f3f4f6"),
  dark: z.object({
    bg: hex.default("#0f1115"), text: hex.default("#e5e7eb"),
    muted: hex.default("#9ca3af"), surface: hex.default("#181b21"),
  }).default({}),
  darkMode: z.enum(["off", "auto", "toggle"]).default("toggle"),
  fontHeading: fontStack.default("Inter, system-ui, sans-serif"),
  fontBody: fontStack.default("Inter, system-ui, sans-serif"),
  /** Uploaded font files (woff2/woff/ttf/otf), shipped inside the theme. Use a family by naming it in fontHeading/fontBody. */
  fonts: z.array(z.object({
    family: z.string().regex(/^[A-Za-z0-9 _-]{1,40}$/, "Letters, numbers, spaces, - and _ only"),
    file: z.string().regex(/^asset:[a-f0-9]{8,64}\.(woff2|woff|ttf|otf)$/),
    weight: z.number().int().min(100).max(900).default(400),
    style: z.enum(["normal", "italic"]).default("normal"),
  })).max(8).default([]),
  radius: z.number().min(0).max(48).default(10),
  spacing: z.enum(["compact", "normal", "relaxed"]).default("normal"),
  shadow: z.enum(["none", "soft", "strong"]).default("soft"),
  /** Where the picture sits on post cards (feed, related, tagged): above the text, beside it, or filling the card behind the text. Sections can override it. */
  cardImage: z.enum(["top", "left", "right", "cover"]).default("top"),
  /** Where section titles (and the eyebrow and sentence under them) sit: at the start or centred. Each section can override it. */
  titleAlign: z.enum(["start", "center"]).default("center"),
  button: z.object({
    size: z.enum(["sm", "md", "lg"]).default("md"),
    weight: z.number().min(400).max(800).default(600),
    uppercase: z.boolean().default(false),
    hover: z.enum(["none", "lift", "zoom", "invert"]).default("lift"),
    corners: z.enum(["theme", "square", "pill"]).default("theme"),
    arrow: z.boolean().default(false),
  }).default({}),
  rtl: z.boolean().default(false),
  /** Show the credit line stored with a library image (photographer / source) wherever it is used. */
  showCredits: z.boolean().default(true),
  customCss: z.string().max(50000).default(""),
  /** Cookie consent with Google Consent Mode v2 (FR-SEO-11). Off unless switched on: it only matters if the site runs analytics or ads. */
  consent: z.object({
    enabled: z.boolean().default(false),
    text: z.string().max(400).default("We use cookies to understand how this site is used. You can accept or reject non-essential cookies."),
    accept: z.string().max(30).default("Accept"), reject: z.string().max(30).default("Reject"),
    settingsLabel: z.string().max(40).default("Cookie settings"),
    policyLabel: z.string().max(40).default(""), policyUrl: z.string().max(300).default(""),
  }).default({}),
  /** Site icons beyond what Ghost makes from the publication icon (FR-GH-08). */
  icons: z.object({
    /** Serve a web app manifest at /manifest/ (name, colours and the publication icon; Ghost can't serve a route that ends in a file extension such as .webmanifest) so the site can be installed to a home screen. Needs the routes file applied on deploy. */
    webManifest: z.boolean().default(false),
    /** "monogram": an SVG icon (one or two letters on the brand colour) for browsers that prefer SVG favicons; it replaces the publication icon in those browsers. */
    svg: z.enum(["off", "monogram"]).default("off"),
    letter: z.string().max(2).regex(/^[^<>&"'\\]*$/, "Letters or numbers only").default(""),
  }).default({}),
  /** Search-engine helpers (FR-SEO-08/10). */
  seo: z.object({
    breadcrumbs: z.boolean().default(true),
    faqSchema: z.boolean().default(true),
    /** Shipped as robots.txt in the theme when not empty. %SITE_URL% becomes the linked Ghost site's address. */
    robots: z.string().max(4000).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f]*$/, "Plain text only").default(""),
    /** Give the /blog/ listing its own search title and description: the generated routes bind it to the Ghost page whose slug is `blog` (`data: page.blog`). Needs the routes file applied on deploy; the deploy makes sure that page exists first. Off: the routes file is unchanged and Ghost gives /blog/ the site title. */
    blogPageMeta: z.boolean().default(false),
    /** The blog page's search title (10-60 characters) and meta description (50-160), written to the Ghost page on deploy. An empty value never overwrites what the page already has. */
    blogMetaTitle: z.string().max(60).refine((v) => v === "" || v.trim().length >= 10, "At least 10 characters").default(""),
    blogMetaDescription: z.string().max(160).refine((v) => v === "" || v.trim().length >= 50, "At least 50 characters").default(""),
  }).default({}),
  /** A public Google Calendar shared by every section that lists events (event list, month calendar, the posts + sidebar events lists). Each section can switch it off, or use a calendar of its own. */
  calendar: z.object({
    google: z.string().max(400).default(""),
    limit: z.number().int().min(1).max(100).default(10),
    /** Tint US holidays (from Google's US holidays calendar) in the month calendar. Each month calendar can follow this, or switch holidays on or off itself. */
    holidays: z.boolean().default(false),
  }).default({}),
  headCode: z.string().max(20000).default(""),
  footCode: z.string().max(20000).default(""),
});
export type DesignSystem = z.infer<typeof DesignSystem>;

/** Section types renamed to match Ghost's own wording ("tags", not "topics"). Saved themes and API calls that still use the old ids keep working. */
export const LEGACY_TYPES: Record<string, string> = { topics: "tags", "topic-spotlight": "tag-spotlight" };
const migrateSection = (v: unknown): unknown => {
  if (!v || typeof v !== "object") return v; const s = v as { type?: unknown; settings?: any };
  let out: any = s;
  if (typeof s.type === "string" && LEGACY_TYPES[s.type]) out = { ...out, type: LEGACY_TYPES[s.type] };
  if (out.type === "post-sidebar" && Array.isArray(out.settings?.widgets) && out.settings.widgets.some((w: any) => w?.type === "topics"))
    out = { ...out, settings: { ...out.settings, widgets: out.settings.widgets.map((w: any) => (w?.type === "topics" ? { ...w, type: "tags" } : w)) } };
  // The post header's title size lost "xl" (it is now small / normal / large): an XL title becomes large.
  if (out.type === "post-header" && out.settings?.titleSize === "xl") out = { ...out, settings: { ...out.settings, titleSize: "large" } };
  // The header and footer's old two-way "contentWidth" became the same width setting every section has.
  if ((out.type === "header" || out.type === "footer") && out.settings && "contentWidth" in out.settings) {
    const { contentWidth, ...rest } = out.settings; out = { ...out, settings: { ...rest, ...(rest.width === undefined ? { width: contentWidth === "full" ? "full" : "normal" } : {}) } };
  }
  // Space above/below used to be typed in pixels (blank = the Design spacing); it is now in em, where 1 is the Design spacing (80px on Normal).
  const PX = 80, em = (px: unknown) => Math.round((Number(px) / PX) * 100) / 100;
  if (out.settings && ["paddingTop", "paddingBottom", "phonePaddingTop", "phonePaddingBottom"].some((k) => k in out.settings)) {
    const { paddingTop, paddingBottom, phonePaddingTop, phonePaddingBottom, ...rest } = out.settings; const n: any = { ...rest };
    if (paddingTop !== undefined) n.spaceAbove = em(paddingTop); if (paddingBottom !== undefined) n.spaceBelow = em(paddingBottom);
    if (phonePaddingTop !== undefined) n.phoneSpaceAbove = em(phonePaddingTop); if (phonePaddingBottom !== undefined) n.phoneSpaceBelow = em(phonePaddingBottom);
    out = { ...out, settings: n };
  }
  if (out.type === "footer" && out.settings && "gapAbove" in out.settings) { const { gapAbove, ...rest } = out.settings; out = { ...out, settings: { ...rest, spaceAbove: em(gapAbove) } }; }
  return out;
};
export const Section = z.preprocess(migrateSection, z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  settings: z.record(z.unknown()),
}));
export type Section = z.infer<typeof Section>;

/** `dropdown` puts the link in a dropdown under the link above it. Ghost menus are flat, so it is stored as a label prefix such as "- ", "> " or "| " (see flattenMenu). */
export const MenuLink = z.object({ label: z.string().trim().min(1).max(58), url: z.string().trim().min(1).max(500), dropdown: z.boolean().default(false) });
export const Redirect = z.object({
  from: z.string().trim().regex(/^\/[^\s?#]*$/, "must be a path starting with /").max(300),
  to: z.string().trim().regex(/^(\/|https?:\/\/)\S*$/, "must be a path or http(s) URL").max(500),
  permanent: z.boolean().default(true),
});
export type MenuLink = z.infer<typeof MenuLink>;
export type Redirect = z.infer<typeof Redirect>;

export const CUSTOM_KEY = /^custom-[a-z0-9][a-z0-9-]{0,38}$/;
export const isCustomPage = (p: string): p is `custom-${string}` => CUSTOM_KEY.test(p);
export const slugifyTemplate = (name: string): string => name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 38) || "template";
/** A picture behind a whole page. Sections with no background of their own (or a glass one) let it show through as the page scrolls. */
export const PageBg = z.object({
  image: z.string().min(1).max(600),
  effect: z.enum(["fixed", "scroll"]).default("fixed"),
  overlay: z.number().int().min(0).max(90).default(35),
  tone: z.enum(["light", "dark"]).default("light"),
  position: z.enum(["center", "top", "bottom", "left", "right"]).default("center"),
});
export type PageBg = z.infer<typeof PageBg>;
export const Theme = z.object({
  name: z.string().min(1).max(80),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  version: z.string().default("0.1.0"),
  design: DesignSystem,
  header: Section,
  footer: Section,
  pages: z.object(Object.fromEntries(PAGE_TYPES.map((p) => [p, z.array(Section)])) as Record<PageType, z.ZodArray<typeof Section>>)
    .catchall(z.array(Section)).refine((p) => Object.keys(p).every((k) => (PAGE_TYPES as readonly string[]).includes(k) || CUSTOM_KEY.test(k)), "Unknown page"),
  /** Custom page templates (Ghost's custom-*.hbs): each has its own sections in pages["custom-<slug>"] and a name, plus an optional accent colour of its own (FR-DS-04). */
  customTemplates: z.record(z.string().regex(/^[a-z0-9][a-z0-9-]{0,38}$/), z.object({ name: z.string().trim().min(1).max(40), brand: z.union([hex, z.literal("")]).default("") })).default({}),
  /** A background picture per page (page types and custom templates). */
  pageBackgrounds: z.record(PageBg).default({}),
  /** Translatable visitor-facing strings (FR-I18N). */
  strings: z.record(z.string()).default({}),
  /** Settings exposed in Ghost Admin (FR-GH-09). */
  ghostSettings: z.array(z.enum(["brand_color"])).default(["brand_color"]),
  /** Ghost navigation to push on deploy (null = leave Ghost's menu alone). FR-MN-01. */
  menu: z.object({ navigation: z.array(MenuLink).max(30), secondary: z.array(MenuLink).max(30), /** The prefix written to Ghost for a dropdown child; the theme understands all of them. */ marker: z.enum(["-", ">", "|"]).default("-") }).nullable().default(null),
  /** "shared": tag and author pages reuse the Blog page layout (only their header differs), so the layout never jumps between them. */
  archive: z.enum(["own", "shared"]).default("own"),
  /** Redirects uploaded to Ghost on deploy; the step is skipped when empty. */
  redirects: z.array(Redirect).max(500).default([]),
  /** The brief an AI caller filled in by interviewing the person (FR-AI-06). Absent on themes made by hand. */
  brief: ThemeBrief.optional(),
}).superRefine((t, ctx) => {
  const keys = Object.keys(t.pages).filter(isCustomPage).map((k) => k.slice(7)); const meta = Object.keys(t.customTemplates);
  if (keys.length > 12) ctx.addIssue({ code: "custom", message: "At most 12 custom templates" });
  for (const k of keys) if (!(k in t.customTemplates)) ctx.addIssue({ code: "custom", message: `Template "${k}" has no name` });
  for (const k of meta) if (!keys.includes(k)) ctx.addIssue({ code: "custom", message: `Template "${k}" has no page` });
  for (const k of Object.keys(t.pageBackgrounds)) if (!(k in t.pages)) ctx.addIssue({ code: "custom", message: `Page "${k}" has a background but no page` });
});
export type Theme = z.infer<typeof Theme>;

export const DEFAULT_STRINGS: Record<string, string> = {
  "Read more": "Read more", "Subscribe": "Subscribe", "Sign in": "Sign in",
  "Older posts": "Older posts", "Posts and updates": "Posts and updates", "Newer posts": "Newer posts", "Page": "Page", "of": "of", "min read": "min read",
  "Page not found": "Page not found", "Back to home": "Back to home",
  "Search": "Search", "Toggle dark mode": "Toggle dark mode", "Posts": "Posts", "By": "By", "Sidebar": "Sidebar", "In {n} days": "In {n} days", "Pause": "Pause", "Resume": "Resume", "Tomorrow": "Tomorrow",
  "Load more": "Load more", "Copy summary": "Copy summary", "Included": "Included", "Flip card": "Flip card", "Got it": "Got it", "Again": "Again", "Shuffle": "Shuffle", "Start over": "Start over", "Card {n} of {total}": "Card {n} of {total}", "Done! {total} cards, {again} needed another look.": "Done! {total} cards, {again} needed another look.", "Browse these posts": "Browse these posts", "Question": "Question", "Start again": "Start again", "Your result": "Your result", "See all articles": "See all articles", "Copy": "Copy", "Copied": "Copied", "Share": "Share",
  "Verifying you are human…": "Verifying you are human…", "Verified": "Verified", "Close": "Close", "Most popular": "Most popular", "raised of": "raised of", "One-off": "One-off", "Monthly": "Monthly", "Gift frequency": "Gift frequency", "supporters": "supporters", "Account": "Account", "Follow": "Follow", "month": "month", "year": "year", "up": "up", "down": "down", "Timeline": "Timeline", "Compare": "Compare", "Latest": "Latest", "Updated": "Updated", "Copy link": "Copy link", "Link copied": "Link copied", "Load content": "Load content", "This content comes from another site. It loads after you accept cookies, or when you choose.": "This content comes from another site. It loads after you accept cookies, or when you choose.", "Previous month": "Previous month", "Next month": "Next month", "Back to top": "Back to top", "Previous slide": "Previous slide", "Next slide": "Next slide", "Pause slideshow": "Pause slideshow", "Play slideshow": "Play slideshow", "Go to slide": "Go to slide", "Previous": "Previous", "Next": "Next", "Image viewer": "Image viewer", "On this page": "On this page", "Show submenu": "Show submenu", "No upcoming events": "No upcoming events", "Days": "Days", "Hours": "Hours", "Minutes": "Minutes", "Seconds": "Seconds", "Filter": "Filter", "No matches": "No matches", "Sold out": "Sold out", "New": "New", "Important": "Important", "Today": "Today", "Thanks": "Thanks", "Operational": "Operational", "Degraded": "Degraded", "Outage": "Outage", "Maintenance": "Maintenance",
};
